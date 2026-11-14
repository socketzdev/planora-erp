-- Estornos manuais rastreáveis: não são reembolsos eletrônicos nem comprovante fiscal.
-- Nenhuma linha de pagamento original é apagada ou reescrita.
CREATE TABLE public.food_payment_refund (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),payment_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_key uuid NOT NULL,method text NOT NULL
   CHECK(method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000000),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 8 AND 120 AND reason !~ '[[:cntrl:]]'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 UNIQUE(tenant_id,company_id,branch_id,payment_id,actor,request_key),
 FOREIGN KEY(tenant_id,company_id,branch_id,payment_id)
  REFERENCES public.food_payment(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_payment_refund_payment_idx ON public.food_payment_refund
 (tenant_id,company_id,branch_id,payment_id,created_at,id);
--> statement-breakpoint
ALTER TABLE public.food_payment_refund ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_payment_refund FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_payment_refund_maintenance ON public.food_payment_refund FOR ALL TO planora_migration
 USING(true) WITH CHECK(true);
CREATE POLICY food_payment_refund_read ON public.food_payment_refund FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
 AND public.food_financial_manager_only(tenant_id,company_id,branch_id)
 AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
  WHERE m.tenant_id=food_payment_refund.tenant_id AND m.company_id=food_payment_refund.company_id
   AND m.branch_id=food_payment_refund.branch_id
   AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_payment_refund FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_payment_refund TO planora_runtime;
--> statement-breakpoint
ALTER TABLE public.food_cash_shift_movement DROP CONSTRAINT food_cash_shift_movement_kind_check;
ALTER TABLE public.food_cash_shift_movement ADD CONSTRAINT food_cash_shift_movement_kind_check
 CHECK(kind IN ('suprimento','sangria','estorno'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_cash_shift_totals(
 p_tenant uuid,p_company uuid,p_branch uuid,p_shift uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE shift public.food_cash_shift%ROWTYPE;
 received bigint;supplied bigint;withdrawn bigint;refunded bigint;expected bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch) THEN RETURN NULL; END IF;
 SELECT * INTO shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_shift;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO received FROM public.food_cash_shift_tender
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 SELECT COALESCE(SUM(amount_cents) FILTER(WHERE kind='suprimento'),0)::bigint,
   COALESCE(SUM(amount_cents) FILTER(WHERE kind='sangria'),0)::bigint,
   COALESCE(SUM(amount_cents) FILTER(WHERE kind='estorno'),0)::bigint
 INTO supplied,withdrawn,refunded FROM public.food_cash_shift_movement
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 expected:=shift.opening_cash_cents+received+supplied-withdrawn-refunded;
 RETURN jsonb_build_object('id',shift.id,'openingCashCents',shift.opening_cash_cents,
  'recordedCashCents',received,'supplyCents',supplied,'withdrawCents',withdrawn,
  'refundCents',refunded,'expectedCashCents',expected,
  'countedCashCents',shift.counted_cash_cents,'differenceCents',shift.difference_cents,
  'status',CASE WHEN shift.closed_at IS NULL THEN 'open' ELSE 'closed' END,
  'openedAt',shift.opened_at,'closedAt',shift.closed_at,
  'openedBy',shift.opened_by,'closedBy',shift.closed_by);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.food_reverse_partial_receipt(
 p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,
 p_receipt uuid,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 s public.food_table_session%ROWTYPE;r public.food_session_partial_receipt%ROWTYPE;
 v_shift uuid;current_cash bigint;fee bigint;total bigint;paid bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
  THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 120
  OR p_reason~'[[:cntrl:]]' THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO s FROM public.food_table_session WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND id=p_session
  AND table_id=p_table FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO r FROM public.food_session_partial_receipt WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND session_id=p_session
  AND id=p_receipt FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF r.reversed_at IS NOT NULL THEN
  IF r.reversal_reason<>btrim(p_reason) THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
  RETURN jsonb_build_object('state','reversed','id',r.id,'replayed',true);
 END IF;
 IF s.state<>'awaiting_bill' OR EXISTS(SELECT 1 FROM public.food_payment
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
    AND session_id=p_session)
 THEN RETURN jsonb_build_object('error','already_closed'); END IF;
 IF r.method='cash' THEN
  SELECT id INTO v_shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
    AND company_id=p_company AND branch_id=p_branch AND closed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','shift_required'); END IF;
  current_cash:=((public.food_cash_shift_totals(p_tenant,p_company,p_branch,v_shift))
    ->>'expectedCashCents')::bigint;
  IF current_cash<r.amount_cents THEN RETURN jsonb_build_object('error','insufficient_cash'); END IF;
  INSERT INTO public.food_cash_shift_movement(tenant_id,company_id,branch_id,
    shift_id,actor,request_key,kind,amount_cents,note)
  VALUES(p_tenant,p_company,p_branch,v_shift,actor,p_receipt,'estorno',r.amount_cents,btrim(p_reason));
 END IF;
 UPDATE public.food_session_partial_receipt
  SET reversed_at=clock_timestamp(),reversed_by=actor,reversal_reason=btrim(p_reason)
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_receipt;
 INSERT INTO public.food_partial_receipt_event(tenant_id,company_id,branch_id,
  receipt_id,actor,event,reason)
 VALUES(p_tenant,p_company,p_branch,p_receipt,actor,'reversed',btrim(p_reason));
 fee:=(s.bill_item_cents*CASE WHEN s.fee_waived THEN 0 ELSE s.bill_fee_percent END+50)/100;
 total:=s.bill_item_cents+fee;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO paid FROM public.food_session_partial_receipt
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
  AND session_id=p_session AND reversed_at IS NULL;
 RETURN jsonb_build_object('state','reversed','id',p_receipt,'replayed',false,
   'paidCents',paid,'remainingCents',total-paid,'totalCents',total);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reverse_partial_receipt(uuid,uuid,uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reverse_partial_receipt(uuid,uuid,uuid,uuid,uuid,uuid,text)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_refund_payment(
 p_tenant uuid,p_company uuid,p_branch uuid,p_payment uuid,p_method text,
 p_amount bigint,p_reason text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 payment public.food_payment%ROWTYPE;prior public.food_payment_refund%ROWTYPE;
 available bigint;already bigint;shift_id uuid;cash_available bigint;new_id uuid;total_refunded bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher')
   OR p_key IS NULL OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 10000000000
   OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 120
   OR p_reason ~ '[[:cntrl:]]'
 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO payment FROM public.food_payment WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_payment FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO prior FROM public.food_payment_refund r WHERE r.tenant_id=p_tenant
   AND r.company_id=p_company AND r.branch_id=p_branch AND r.payment_id=p_payment
   AND r.actor=actor AND r.request_key=p_key FOR UPDATE;
 IF FOUND THEN
   IF prior.method<>p_method OR prior.amount_cents<>p_amount OR prior.reason<>btrim(p_reason)
     THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   RETURN jsonb_build_object('id',prior.id,'state','refunded','replayed',true,
     'amountCents',prior.amount_cents);
 END IF;
 IF payment.method='mixed' THEN
   SELECT COALESCE(SUM(amount_cents),0)::bigint INTO available FROM public.food_payment_split
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND payment_id=p_payment AND method=p_method;
 ELSIF payment.method=p_method THEN available:=payment.amount_cents;
 ELSE available:=0;
 END IF;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO already FROM public.food_payment_refund
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
   AND payment_id=p_payment AND method=p_method;
 IF p_amount>available-already
   THEN RETURN jsonb_build_object('error','over_refund','remainingCents',GREATEST(0,available-already)); END IF;
 IF p_method='cash' THEN
   SELECT id INTO shift_id FROM public.food_cash_shift WHERE tenant_id=p_tenant
     AND company_id=p_company AND branch_id=p_branch AND closed_at IS NULL FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','shift_required'); END IF;
   cash_available:=((public.food_cash_shift_totals(p_tenant,p_company,p_branch,shift_id))
     ->>'expectedCashCents')::bigint;
   IF cash_available<p_amount THEN RETURN jsonb_build_object('error','insufficient_cash'); END IF;
 END IF;
 INSERT INTO public.food_payment_refund(tenant_id,company_id,branch_id,
   payment_id,actor,request_key,method,amount_cents,reason)
 VALUES(p_tenant,p_company,p_branch,p_payment,actor,p_key,p_method,p_amount,btrim(p_reason))
 RETURNING id INTO new_id;
 IF p_method='cash' THEN
   INSERT INTO public.food_cash_shift_movement(tenant_id,company_id,branch_id,
     shift_id,actor,request_key,kind,amount_cents,note)
   VALUES(p_tenant,p_company,p_branch,shift_id,actor,p_key,'estorno',p_amount,btrim(p_reason));
 END IF;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO total_refunded FROM public.food_payment_refund
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND payment_id=p_payment;
 RETURN jsonb_build_object('id',new_id,'state','refunded','replayed',false,
   'amountCents',p_amount,'totalRefundedCents',total_refunded,
   'paymentGrossCents',payment.amount_cents,'paymentNetCents',payment.amount_cents-total_refunded);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_refund_payment(uuid,uuid,uuid,uuid,text,bigint,text,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_refund_payment(uuid,uuid,uuid,uuid,text,bigint,text,uuid)
 TO planora_runtime;
