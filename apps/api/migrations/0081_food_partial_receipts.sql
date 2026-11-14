-- Recebimentos parciais manuais. O pagamento consolidado só existe após quitação integral.
-- Não há gateway, captura de Pix/cartão, nem prova de liquidação.
ALTER TABLE public.food_payment ADD COLUMN partial_installments boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE public.food_session_partial_receipt (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),session_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_key uuid NOT NULL,
 method text NOT NULL CHECK(method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reversed_at timestamptz,reversed_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
 reversal_reason text CHECK(reversal_reason IS NULL OR (length(btrim(reversal_reason)) BETWEEN 8 AND 200 AND reversal_reason !~ '[[:cntrl:]]')),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 UNIQUE(tenant_id,company_id,branch_id,session_id,actor,request_key),
 FOREIGN KEY(tenant_id,company_id,branch_id,session_id)
  REFERENCES public.food_table_session(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
 CHECK((reversed_at IS NULL AND reversed_by IS NULL AND reversal_reason IS NULL) OR
       (reversed_at IS NOT NULL AND reversed_by IS NOT NULL AND reversal_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX food_session_partial_active ON public.food_session_partial_receipt
 (tenant_id,company_id,branch_id,session_id,created_at,id) WHERE reversed_at IS NULL;
--> statement-breakpoint
CREATE TABLE public.food_partial_receipt_event (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),receipt_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 event text NOT NULL CHECK(event IN ('received','reversed')),
 reason text NOT NULL DEFAULT '' CHECK(length(reason)<=200 AND reason !~ '[[:cntrl:]]'),
 at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 FOREIGN KEY(tenant_id,company_id,branch_id,receipt_id)
  REFERENCES public.food_session_partial_receipt(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_session_partial_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_session_partial_receipt FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_partial_receipt_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_partial_receipt_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_session_partial_migration ON public.food_session_partial_receipt
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_partial_event_migration ON public.food_partial_receipt_event
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_session_partial_read ON public.food_session_partial_receipt FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
  AND public.food_cash_read_allowed(tenant_id,company_id,branch_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
  WHERE m.tenant_id=food_session_partial_receipt.tenant_id
    AND m.company_id=food_session_partial_receipt.company_id
    AND m.branch_id=food_session_partial_receipt.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_partial_event_read ON public.food_partial_receipt_event FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
  AND public.food_cash_read_allowed(tenant_id,company_id,branch_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
  WHERE m.tenant_id=food_partial_receipt_event.tenant_id
    AND m.company_id=food_partial_receipt_event.company_id
    AND m.branch_id=food_partial_receipt_event.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_session_partial_receipt,public.food_partial_receipt_event
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_session_partial_receipt,public.food_partial_receipt_event TO planora_runtime;
--> statement-breakpoint
-- O caminho antigo de "finalizar tudo" nunca pode registrar saldo completo
-- quando existem parcelas em aberto. Runtime não consegue inserir no payment;
-- somente o novo finalizador escreve partial_installments=true.
CREATE FUNCTION public.food_partial_payment_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT NEW.partial_installments AND EXISTS(
  SELECT 1 FROM public.food_session_partial_receipt r
  WHERE r.tenant_id=NEW.tenant_id AND r.company_id=NEW.company_id
    AND r.branch_id=NEW.branch_id AND r.session_id=NEW.session_id AND r.reversed_at IS NULL
 ) THEN
  RAISE EXCEPTION 'FOOD_PARTIAL_CLOSURE_REQUIRED' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_partial_payment_guard()
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
CREATE TRIGGER food_payment_guard_partial BEFORE INSERT ON public.food_payment
 FOR EACH ROW EXECUTE FUNCTION public.food_partial_payment_guard();
--> statement-breakpoint
-- O percentual da taxa ou valor da conta não pode mudar após recebimento parcial.
CREATE FUNCTION public.food_partial_quote_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF (OLD.fee_waived IS DISTINCT FROM NEW.fee_waived
     OR OLD.bill_fee_percent IS DISTINCT FROM NEW.bill_fee_percent
     OR OLD.bill_item_cents IS DISTINCT FROM NEW.bill_item_cents)
   AND EXISTS(SELECT 1 FROM public.food_session_partial_receipt r
    WHERE r.tenant_id=NEW.tenant_id AND r.company_id=NEW.company_id
      AND r.branch_id=NEW.branch_id AND r.session_id=NEW.id AND r.reversed_at IS NULL)
 THEN RAISE EXCEPTION 'FOOD_PARTIAL_QUOTE_FROZEN' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_partial_quote_guard()
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
CREATE TRIGGER food_partial_quote_frozen BEFORE UPDATE OF fee_waived,bill_fee_percent,bill_item_cents
 ON public.food_table_session FOR EACH ROW EXECUTE FUNCTION public.food_partial_quote_guard();
--> statement-breakpoint
-- Dinheiro parcial entra no turno na hora do recebimento, não no fechamento.
ALTER TABLE public.food_cash_shift_tender DROP CONSTRAINT food_cash_shift_tender_source_kind_check;
ALTER TABLE public.food_cash_shift_tender ADD CONSTRAINT food_cash_shift_tender_source_kind_check
 CHECK(source_kind IN ('table','pos','delivery','partial'));
--> statement-breakpoint
ALTER TABLE public.food_cash_shift_movement DROP CONSTRAINT food_cash_shift_movement_kind_check;
ALTER TABLE public.food_cash_shift_movement ADD CONSTRAINT food_cash_shift_movement_kind_check
 CHECK(kind IN ('suprimento','sangria','refund'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_cash_shift_attach_trigger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid;v_company uuid;v_branch uuid;v_source_kind text;
 v_source_id uuid;v_part smallint:=0;v_amount bigint:=0;v_shift uuid;
 actor text:=NULLIF(current_setting('planora.user_id',true),'');
 installments boolean;
BEGIN
 v_tenant:=NEW.tenant_id;v_company:=NEW.company_id;v_branch:=NEW.branch_id;
 IF TG_TABLE_NAME='food_payment' THEN
   IF NEW.partial_installments THEN RETURN NEW; END IF;
   v_source_kind:='table';v_source_id:=NEW.id;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_payment_split' THEN
   v_source_kind:='table';v_source_id:=NEW.payment_id;v_part:=NEW.ordinal;
   SELECT p.partial_installments INTO installments FROM public.food_payment p
    WHERE p.tenant_id=v_tenant AND p.company_id=v_company AND p.branch_id=v_branch
      AND p.id=NEW.payment_id;
   IF installments THEN RETURN NEW; END IF;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_session_partial_receipt' THEN
   v_source_kind:='partial';v_source_id:=NEW.id;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_pos_sale' THEN
   v_source_kind:='pos';v_source_id:=NEW.id;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_delivery_order' THEN
   v_source_kind:='delivery';v_source_id:=NEW.id;
   IF NEW.paid_method='cash' THEN v_amount:=NEW.total_cents; END IF;
 ELSE RETURN NEW; END IF;
 IF v_amount<=0 THEN RETURN NEW; END IF;
 IF actor IS NULL THEN RAISE EXCEPTION 'FOOD_CASH_ACTOR_MISSING' USING ERRCODE='P0001'; END IF;
 SELECT id INTO v_shift FROM public.food_cash_shift WHERE tenant_id=v_tenant
  AND company_id=v_company AND branch_id=v_branch AND closed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 INSERT INTO public.food_cash_shift_tender(tenant_id,company_id,branch_id,shift_id,
  source_kind,source_id,source_part,amount_cents,actor)
 VALUES(v_tenant,v_company,v_branch,v_shift,v_source_kind,v_source_id,v_part,v_amount,actor);
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER food_cash_partial_tender AFTER INSERT ON public.food_session_partial_receipt
 FOR EACH ROW EXECUTE FUNCTION public.food_cash_shift_attach_trigger();
--> statement-breakpoint
CREATE FUNCTION public.food_record_partial_receipt(
 p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,
 p_method text,p_amount bigint,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 session_row public.food_table_session%ROWTYPE;
 prior public.food_session_partial_receipt%ROWTYPE;
 v_payment public.food_payment%ROWTYPE;
 fee bigint;total bigint;paid bigint;active_count integer;receipt_count integer;
 new_id uuid;part record;ordinal integer:=0;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_key IS NULL OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 10000000000
  OR p_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher')
  THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO session_row FROM public.food_table_session WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND id=p_session AND table_id=p_table FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO prior FROM public.food_session_partial_receipt r
  WHERE r.tenant_id=p_tenant AND r.company_id=p_company AND r.branch_id=p_branch
   AND r.session_id=p_session AND r.actor=NULLIF(current_setting('planora.user_id',true),'') AND r.request_key=p_key FOR UPDATE;
 IF FOUND THEN
   IF prior.method<>p_method OR prior.amount_cents<>p_amount
     THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   IF prior.reversed_at IS NOT NULL THEN RETURN jsonb_build_object('error','receipt_reversed'); END IF;
   fee:=(COALESCE(session_row.bill_item_cents,0)
     *CASE WHEN session_row.fee_waived THEN 0 ELSE COALESCE(session_row.bill_fee_percent,0) END+50)/100;
   total:=COALESCE(session_row.bill_item_cents,0)+fee;
   SELECT COALESCE(SUM(r.amount_cents),0)::bigint INTO paid
     FROM public.food_session_partial_receipt r WHERE r.tenant_id=p_tenant
      AND r.company_id=p_company AND r.branch_id=p_branch AND r.session_id=p_session
      AND r.reversed_at IS NULL;
   RETURN jsonb_build_object('id',prior.id,'replayed',true,'state',session_row.state,
     'amountCents',prior.amount_cents,'paidCents',paid,'remainingCents',GREATEST(0,total-paid),
     'totalCents',total);
 END IF;
 IF session_row.state<>'awaiting_bill' OR session_row.bill_item_cents IS NULL
   THEN RETURN jsonb_build_object('error','bill_required'); END IF;
 IF EXISTS(SELECT 1 FROM public.food_session_item WHERE tenant_id=p_tenant AND company_id=p_company
  AND branch_id=p_branch AND session_id=p_session AND state='draft')
   THEN RETURN jsonb_build_object('error','pending_drafts'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.food_session_item WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND session_id=p_session AND state<>'cancelled')
   THEN RETURN jsonb_build_object('error','empty_session'); END IF;
 fee:=(session_row.bill_item_cents
  *CASE WHEN session_row.fee_waived THEN 0 ELSE session_row.bill_fee_percent END+50)/100;
 total:=session_row.bill_item_cents+fee;
 SELECT COALESCE(SUM(r.amount_cents),0)::bigint,COUNT(*)::integer
 INTO paid,active_count FROM public.food_session_partial_receipt r
  WHERE r.tenant_id=p_tenant AND r.company_id=p_company AND r.branch_id=p_branch
   AND r.session_id=p_session AND r.reversed_at IS NULL;
 IF active_count>=30 THEN RETURN jsonb_build_object('error','receipt_limit'); END IF;
 SELECT COUNT(*)::integer INTO receipt_count FROM public.food_session_partial_receipt r
  WHERE r.tenant_id=p_tenant AND r.company_id=p_company AND r.branch_id=p_branch AND r.session_id=p_session;
 IF receipt_count>=100 THEN RETURN jsonb_build_object('error','receipt_limit'); END IF;
 IF p_amount>total-paid THEN RETURN jsonb_build_object('error','overpayment',
   'remainingCents',GREATEST(0,total-paid)); END IF;
 INSERT INTO public.food_session_partial_receipt(tenant_id,company_id,branch_id,
  session_id,actor,request_key,method,amount_cents)
 VALUES(p_tenant,p_company,p_branch,p_session,actor,p_key,p_method,p_amount) RETURNING id INTO new_id;
 INSERT INTO public.food_partial_receipt_event(tenant_id,company_id,branch_id,receipt_id,actor,event)
 VALUES(p_tenant,p_company,p_branch,new_id,actor,'received');
 paid:=paid+p_amount;
 IF paid=total THEN
   INSERT INTO public.food_payment(tenant_id,company_id,branch_id,session_id,
    method,amount_cents,fee_cents,received_by,partial_installments)
   VALUES(p_tenant,p_company,p_branch,p_session,
    CASE WHEN active_count=0 THEN p_method ELSE 'mixed' END,total,fee,actor,true)
   RETURNING * INTO v_payment;
   IF active_count>0 THEN
   FOR part IN SELECT method,amount_cents FROM public.food_session_partial_receipt
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
     AND session_id=p_session AND reversed_at IS NULL ORDER BY created_at,id LOOP
     ordinal:=ordinal+1;
     INSERT INTO public.food_payment_split(tenant_id,company_id,branch_id,payment_id,
       ordinal,method,amount_cents)
     VALUES(p_tenant,p_company,p_branch,v_payment.id,ordinal,part.method,part.amount_cents);
   END LOOP;
   END IF;
   UPDATE public.food_table_session SET state='closed',closed_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_session;
   UPDATE public.food_table SET status='free'
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_table;
   PERFORM public.food_session_insert_event(p_tenant,p_company,p_branch,p_session,
     actor,'session_closed',jsonb_build_object('method','mixed','amountCents',total,
     'feeCents',fee,'partialReceipts',active_count+1));
 END IF;
 RETURN jsonb_build_object('id',new_id,'replayed',false,
  'state',CASE WHEN paid=total THEN 'closed' ELSE 'awaiting_bill' END,
  'amountCents',p_amount,'paidCents',paid,'remainingCents',total-paid,'totalCents',total);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_record_partial_receipt(uuid,uuid,uuid,uuid,uuid,text,bigint,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_record_partial_receipt(uuid,uuid,uuid,uuid,uuid,text,bigint,uuid)
 TO planora_runtime;

--> statement-breakpoint
-- Estorno MANUAL somente de recebimentos em aberto, sem apagar os registros.
-- A confirmação do dinheiro devolvido é dada pelo operador, fora do sistema.
CREATE FUNCTION public.food_reverse_partial_receipt(
 p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,
 p_receipt uuid,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 sess public.food_table_session%ROWTYPE;
 rec public.food_session_partial_receipt%ROWTYPE;
 shift_id uuid; money_logged boolean;paid bigint;total bigint;fee bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
  THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 8 AND 200
  OR p_reason~'[[:cntrl:]]' THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO sess FROM public.food_table_session
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
    AND table_id=p_table AND id=p_session FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO rec FROM public.food_session_partial_receipt
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
    AND session_id=p_session AND id=p_receipt FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF rec.reversed_at IS NOT NULL THEN
  IF rec.reversal_reason<>btrim(p_reason) THEN
   RETURN jsonb_build_object('error','reversal_conflict'); END IF;
  RETURN jsonb_build_object('id',rec.id,'state','reversed','replayed',true);
 END IF;
 -- Após quitar e fechar, exigimos um fluxo separado de devolução da venda fechada.
 IF sess.state<>'awaiting_bill' THEN RETURN jsonb_build_object('error','session_closed'); END IF;
 IF rec.method='cash' THEN
  SELECT EXISTS(SELECT 1 FROM public.food_cash_shift_tender t
    WHERE t.tenant_id=p_tenant AND t.company_id=p_company AND t.branch_id=p_branch
      AND t.source_kind='partial' AND t.source_id=p_receipt)
   INTO money_logged;
  IF money_logged THEN
   SELECT id INTO shift_id FROM public.food_cash_shift
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND closed_at IS NULL FOR UPDATE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','cash_shift_required'); END IF;
   IF ((public.food_cash_shift_totals(p_tenant,p_company,p_branch,shift_id))->>'expectedCashCents')::bigint < rec.amount_cents
   THEN RETURN jsonb_build_object('error','insufficient_cash'); END IF;
   INSERT INTO public.food_cash_shift_movement(tenant_id,company_id,branch_id,
      shift_id,actor,request_key,kind,amount_cents,note)
   VALUES(p_tenant,p_company,p_branch,shift_id,actor,p_receipt,
    'refund',rec.amount_cents,left(btrim(p_reason),120));
  END IF;
 END IF;
 UPDATE public.food_session_partial_receipt
  SET reversed_at=clock_timestamp(),reversed_by=NULLIF(current_setting('planora.user_id',true),''),reversal_reason=btrim(p_reason)
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_receipt;
 INSERT INTO public.food_partial_receipt_event(tenant_id,company_id,branch_id,
  receipt_id,actor,event,reason)
 VALUES(p_tenant,p_company,p_branch,p_receipt,actor,'reversed',btrim(p_reason));
 fee:=(COALESCE(sess.bill_item_cents,0)
    *CASE WHEN sess.fee_waived THEN 0 ELSE COALESCE(sess.bill_fee_percent,0) END+50)/100;
 total:=COALESCE(sess.bill_item_cents,0)+fee;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO paid
 FROM public.food_session_partial_receipt WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND session_id=p_session
  AND reversed_at IS NULL;
 RETURN jsonb_build_object('id',rec.id,'state','reversed','replayed',false,
  'paidCents',paid,'remainingCents',total-paid,'totalCents',total);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reverse_partial_receipt(uuid,uuid,uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reverse_partial_receipt(uuid,uuid,uuid,uuid,uuid,uuid,text)
 TO planora_runtime;
--> statement-breakpoint
-- Sangria voluntária e estorno manual não se misturam na auditoria do caixa.
CREATE OR REPLACE FUNCTION public.food_cash_shift_totals(
 p_tenant uuid,p_company uuid,p_branch uuid,p_shift uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE shift public.food_cash_shift%ROWTYPE;received bigint;supplied bigint;withdrawn bigint;refunded bigint;expected bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch) THEN RETURN NULL; END IF;
 SELECT * INTO shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_shift;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO received FROM public.food_cash_shift_tender
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 SELECT COALESCE(SUM(amount_cents) FILTER(WHERE kind='suprimento'),0)::bigint,
   COALESCE(SUM(amount_cents) FILTER(WHERE kind='sangria'),0)::bigint,
   COALESCE(SUM(amount_cents) FILTER(WHERE kind='refund'),0)::bigint
   INTO supplied,withdrawn,refunded FROM public.food_cash_shift_movement
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 expected:=shift.opening_cash_cents+received+supplied-withdrawn-refunded;
 RETURN jsonb_build_object('id',shift.id,'openingCashCents',shift.opening_cash_cents,
   'recordedCashCents',received,'supplyCents',supplied,'withdrawCents',withdrawn,
   'refundCents',refunded,'expectedCashCents',expected,'countedCashCents',shift.counted_cash_cents,
   'differenceCents',shift.difference_cents,'status',CASE WHEN shift.closed_at IS NULL THEN 'open' ELSE 'closed' END,
   'openedAt',shift.opened_at,'closedAt',shift.closed_at,'openedBy',shift.opened_by,'closedBy',shift.closed_by);
END;
$$;
--> statement-breakpoint
-- Não alterar saldos de sessão já parcialmente recebida via alteração tardia do item.
CREATE FUNCTION public.food_partial_item_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.food_session_partial_receipt r WHERE
   r.tenant_id=OLD.tenant_id AND r.company_id=OLD.company_id
   AND r.branch_id=OLD.branch_id AND r.session_id=OLD.session_id
   AND r.reversed_at IS NULL)
   AND (TG_OP='DELETE' OR OLD.unit_price_cents IS DISTINCT FROM NEW.unit_price_cents
     OR OLD.quantity IS DISTINCT FROM NEW.quantity
     OR (OLD.state<>'cancelled' AND NEW.state='cancelled'))
 THEN RAISE EXCEPTION 'FOOD_PARTIAL_QUOTE_FROZEN' USING ERRCODE='P0001'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_partial_item_guard()
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
CREATE TRIGGER food_partial_item_freeze BEFORE UPDATE OR DELETE ON public.food_session_item
 FOR EACH ROW EXECUTE FUNCTION public.food_partial_item_guard();
