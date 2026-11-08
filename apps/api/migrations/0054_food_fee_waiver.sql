-- Remoção da taxa de serviço por conta (spec C21.1): o atendente com permissão
-- de operar a unidade pode retirar ou devolver a taxa de uma sessão aberta.
-- Cada mudança gera evento com percentual e base no momento da decisão;
-- conta pedida e fechamento passam a respeitar a remoção.
ALTER TABLE public.food_table_session ADD COLUMN fee_waived boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE public.food_session_event DROP CONSTRAINT food_session_event_event_check;
--> statement-breakpoint
ALTER TABLE public.food_session_event ADD CONSTRAINT food_session_event_event_check
  CHECK (event IN ('opened','item_added','item_updated','item_removed','items_sent','item_preparing','item_ready','item_delivered','item_cancelled','bill_requested','transfer','session_closed','fee_waived','fee_restored'));
--> statement-breakpoint
CREATE FUNCTION public.food_set_session_fee_waiver(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_waived boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; item_total bigint; fee_percent smallint;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_waived IS NULL THEN RAISE EXCEPTION 'invalid waiver' USING ERRCODE = '22023'; END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state = 'closed' THEN RETURN jsonb_build_object('error', 'session_closed'); END IF;
  IF session_row.fee_waived = p_waived THEN RETURN jsonb_build_object('feeWaived', p_waived, 'changed', false); END IF;
  SELECT COALESCE(SUM(i.unit_price_cents * i.quantity), 0) INTO item_total FROM public.food_session_item i
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch AND i.session_id = p_session AND i.state <> 'cancelled';
  SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent FROM public.food_branch_config c
    WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
  fee_percent := COALESCE(fee_percent, 0);
  UPDATE public.food_table_session SET fee_waived = p_waived
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor,
    CASE WHEN p_waived THEN 'fee_waived' ELSE 'fee_restored' END,
    jsonb_build_object('serviceFeePercent', fee_percent, 'itemCents', item_total, 'feeCents', (item_total * fee_percent + 50) / 100));
  RETURN jsonb_build_object('feeWaived', p_waived, 'changed', true);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_set_session_fee_waiver(uuid, uuid, uuid, uuid, uuid, boolean) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_set_session_fee_waiver(uuid, uuid, uuid, uuid, uuid, boolean) TO planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_request_bill(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE session_row public.food_table_session%ROWTYPE; total_cents bigint; item_count bigint; pending integer; fee_percent smallint; fee_cents bigint;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state = 'closed' THEN RETURN jsonb_build_object('error', 'session_closed'); END IF;
  SELECT COUNT(*) INTO pending FROM public.food_session_item
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND session_id = p_session AND state = 'draft';
  IF pending > 0 AND session_row.state <> 'awaiting_bill' THEN
    RETURN jsonb_build_object('error', 'pending_drafts');
  END IF;
  IF session_row.state <> 'awaiting_bill' THEN
    UPDATE public.food_table_session SET state = 'awaiting_bill' WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
    UPDATE public.food_table SET status = 'awaiting_bill' WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table;
    PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
      NULLIF(current_setting('planora.user_id', true), ''), 'bill_requested', '{}'::jsonb);
  END IF;
  SELECT COALESCE(SUM(i.unit_price_cents * i.quantity), 0), COALESCE(COUNT(*) FILTER (WHERE i.state <> 'cancelled'), 0)
    INTO total_cents, item_count
    FROM public.food_session_item i
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch AND i.session_id = p_session AND i.state <> 'cancelled';
  SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent
    FROM public.food_branch_config c
    WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
  fee_percent := COALESCE(fee_percent, 0);
  IF session_row.fee_waived THEN fee_percent := 0; END IF;
  fee_cents := (total_cents * fee_percent + 50) / 100;
  RETURN jsonb_build_object('state', 'awaiting_bill', 'itemCents', total_cents, 'feeCents', fee_cents,
    'totalCents', total_cents + fee_cents, 'serviceFeePercent', fee_percent, 'feeWaived', session_row.fee_waived, 'itemCount', item_count);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_close_session(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_method text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; payment public.food_payment%ROWTYPE;
  item_total bigint; item_count bigint; fee_percent smallint; fee_cents bigint; payable bigint;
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
    RETURN jsonb_build_object('state', 'closed', 'amountCents', payment.amount_cents, 'feeCents', payment.fee_cents, 'method', payment.method, 'replayed', true);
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
  SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent
    FROM public.food_branch_config c
    WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
  fee_percent := COALESCE(fee_percent, 0);
  IF session_row.fee_waived THEN fee_percent := 0; END IF;
  fee_cents := (item_total * fee_percent + 50) / 100;
  payable := item_total + fee_cents;
  INSERT INTO public.food_payment (tenant_id, company_id, branch_id, session_id, method, amount_cents, fee_cents, received_by)
    VALUES (p_tenant, p_company, p_branch, p_session, p_method, payable, fee_cents, actor)
    RETURNING * INTO payment;
  UPDATE public.food_table_session
    SET state = 'closed', closed_at = clock_timestamp()
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  UPDATE public.food_table
    SET status = 'free'
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor, 'session_closed',
    jsonb_build_object('method', p_method, 'amountCents', payable, 'itemCents', item_total, 'feeCents', fee_cents, 'feeWaived', session_row.fee_waived));
  RETURN jsonb_build_object('state', 'closed', 'amountCents', payable, 'feeCents', fee_cents, 'method', p_method, 'replayed', false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) TO planora_runtime;
