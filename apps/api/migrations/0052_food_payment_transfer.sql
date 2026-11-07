-- Fechamento de conta com pagamento manual pelo operador autorizado e transferência de mesa.
-- O pagamento é registrado no banco (sem gateway); a mesa só é liberada após o registro.
ALTER TABLE public.food_session_event DROP CONSTRAINT food_session_event_event_check;
--> statement-breakpoint
ALTER TABLE public.food_session_event ADD CONSTRAINT food_session_event_event_check
  CHECK (event IN ('opened','item_added','item_updated','item_removed','items_sent','item_preparing','item_ready','item_delivered','item_cancelled','bill_requested','transfer','session_closed'));
--> statement-breakpoint
CREATE TABLE public.food_payment (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  session_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  method text NOT NULL CHECK (method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  received_by text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, company_id, branch_id, id),
  CONSTRAINT food_payment_session_unique UNIQUE (tenant_id, company_id, branch_id, session_id),
  FOREIGN KEY (tenant_id, company_id, branch_id, session_id)
    REFERENCES public.food_table_session(tenant_id, company_id, branch_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_payment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_payment FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_payment_maintenance ON public.food_payment FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_payment_read ON public.food_payment FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id = food_payment.tenant_id AND b.company_id = food_payment.company_id AND b.id = food_payment.branch_id));
--> statement-breakpoint
REVOKE ALL ON public.food_payment FROM PUBLIC, planora_runtime, planora_control, planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_payment TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_close_session(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_method text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; payment public.food_payment%ROWTYPE;
  item_total bigint; item_count bigint;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher') THEN
    RAISE EXCEPTION 'invalid method' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch
      AND id = p_session AND table_id = p_table FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  -- Idempotente: pagar duas vezes a mesma sessão não cria segundo registro.
  SELECT * INTO payment FROM public.food_payment
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND session_id = p_session;
  IF FOUND THEN
    RETURN jsonb_build_object('state', 'closed', 'amountCents', payment.amount_cents, 'method', payment.method, 'replayed', true);
  END IF;
  IF session_row.state = 'closed' THEN
    RETURN jsonb_build_object('error', 'session_closed');
  END IF;
  SELECT COALESCE(SUM(i.unit_price_cents * i.quantity), 0), COUNT(*)
    INTO item_total, item_count
    FROM public.food_session_item i
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.session_id = p_session AND i.state <> 'cancelled';
  IF item_count = 0 THEN
    RETURN jsonb_build_object('error', 'empty_session');
  END IF;
  INSERT INTO public.food_payment (tenant_id, company_id, branch_id, session_id, method, amount_cents, received_by)
    VALUES (p_tenant, p_company, p_branch, p_session, p_method, item_total, actor)
    RETURNING * INTO payment;
  UPDATE public.food_table_session
    SET state = 'closed', closed_at = clock_timestamp()
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  UPDATE public.food_table
    SET status = 'free'
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor, 'session_closed',
    jsonb_build_object('method', p_method, 'amountCents', item_total));
  RETURN jsonb_build_object('state', 'closed', 'amountCents', item_total, 'method', p_method, 'replayed', false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_transfer_session(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_target_table uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; target public.food_table%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_target_table = p_table THEN
    RAISE EXCEPTION 'target is source' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch
      AND id = p_session AND table_id = p_table FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state NOT IN ('open', 'awaiting_bill') THEN
    RETURN jsonb_build_object('error', 'session_closed');
  END IF;
  SELECT * INTO target FROM public.food_table
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_target_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'target_not_found'); END IF;
  IF target.status <> 'free' OR EXISTS (
    SELECT 1 FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch
      AND table_id = p_target_table AND state IN ('open', 'awaiting_bill')
  ) THEN
    RETURN jsonb_build_object('error', 'target_unavailable', 'status', target.status);
  END IF;
  UPDATE public.food_table_session
    SET table_id = p_target_table
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  UPDATE public.food_table SET status = 'occupied'
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_target_table AND status = 'free';
  UPDATE public.food_table SET status = 'free'
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor, 'transfer',
    jsonb_build_object('fromTableId', p_table, 'toTableId', p_target_table));
  RETURN jsonb_build_object('state', 'transferred', 'tableId', p_target_table);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_transfer_session(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_transfer_session(uuid, uuid, uuid, uuid, uuid, uuid) TO planora_runtime;
