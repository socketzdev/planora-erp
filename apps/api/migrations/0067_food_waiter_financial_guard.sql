-- Harden finance and CRM/stock SQL boundaries as defense in depth.
-- HTTP role checks alone do not protect direct SECURITY DEFINER function calls.
CREATE OR REPLACE FUNCTION public.food_lock_service_manage(p_tenant uuid,p_company uuid,p_branch uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF session_user <> 'planora_runtime' OR actor IS NULL OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN false; END IF;
  -- Explicit waiter assignments take precedence over old manager privileges.
  IF EXISTS(SELECT 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company AND a.user_id=actor AND a.role='waiter'
    FOR SHARE NOWAIT) THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant WHERE id=p_tenant AND status='active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant_membership WHERE tenant_id=p_tenant AND user_id=actor AND status='active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_company_scope WHERE tenant_id=p_tenant AND company_id=p_company AND user_id=actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.branch WHERE tenant_id=p_tenant AND company_id=p_company AND id=p_branch FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_branch_scope WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND user_id=actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.company_profile WHERE tenant_id=p_tenant AND company_id=p_company AND ecosystem_id='food' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.food_table_permission WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND user_id=actor AND permission='manage' FOR SHARE NOWAIT;
  RETURN FOUND;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.food_financial_manager_only(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT public.food_session_lock(p_tenant,p_company,p_branch) THEN RETURN false; END IF;
  RETURN NOT EXISTS(SELECT 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company
      AND a.user_id=NULLIF(current_setting('planora.user_id',true),'') AND a.role='waiter'
      FOR SHARE NOWAIT);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_financial_manager_only(uuid,uuid,uuid)
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_close_session(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_method text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; payment public.food_payment%ROWTYPE;
  item_total bigint; item_count bigint; fee_percent smallint; fee_cents bigint; payable bigint;
BEGIN
  IF NOT public.food_financial_manager_only(p_tenant, p_company, p_branch) THEN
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
  IF session_row.bill_fee_percent IS NOT NULL THEN
    fee_percent := session_row.bill_fee_percent;
    item_total := session_row.bill_item_cents;
  ELSE
    -- Fechamento direto sem pedido prévio ainda utiliza o valor configurado agora.
    SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent
      FROM public.food_branch_config c
      WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
    fee_percent := COALESCE(fee_percent, 0);
  END IF;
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
CREATE OR REPLACE FUNCTION public.food_set_session_fee_waiver(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_waived boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; item_total bigint; fee_percent smallint;
BEGIN
  IF NOT public.food_financial_manager_only(p_tenant, p_company, p_branch) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_waived IS NULL THEN RAISE EXCEPTION 'invalid waiver' USING ERRCODE = '22023'; END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state = 'closed' THEN RETURN jsonb_build_object('error', 'session_closed'); END IF;
  IF session_row.fee_waived = p_waived THEN RETURN jsonb_build_object('feeWaived', p_waived, 'changed', false); END IF;
  SELECT COALESCE(SUM(i.unit_price_cents * i.quantity), 0) INTO item_total FROM public.food_session_item i
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch AND i.session_id = p_session AND i.state <> 'cancelled';
  IF session_row.bill_fee_percent IS NOT NULL THEN
    fee_percent := session_row.bill_fee_percent;
    item_total := session_row.bill_item_cents;
  ELSE
    SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent FROM public.food_branch_config c
      WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
    fee_percent := COALESCE(fee_percent, 0);
  END IF;
  UPDATE public.food_table_session SET fee_waived = p_waived
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor,
    CASE WHEN p_waived THEN 'fee_waived' ELSE 'fee_restored' END,
    jsonb_build_object('serviceFeePercent', fee_percent, 'itemCents', item_total, 'feeCents', (item_total * fee_percent + 50) / 100));
  RETURN jsonb_build_object('feeWaived', p_waived, 'changed', true);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_set_service_fee(
  p_tenant uuid, p_company uuid, p_branch uuid, p_percent integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
BEGIN
  IF NOT public.food_financial_manager_only(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_percent IS NULL OR p_percent < 0 OR p_percent > 20 THEN
    RAISE EXCEPTION 'invalid percent' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.food_branch_config (tenant_id, company_id, branch_id, service_fee_percent, updated_by)
    VALUES (p_tenant, p_company, p_branch, p_percent::smallint, actor)
    ON CONFLICT (tenant_id, company_id, branch_id)
    DO UPDATE SET service_fee_percent = EXCLUDED.service_fee_percent, updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp();
  RETURN jsonb_build_object('serviceFeePercent', p_percent::smallint);
END;
$$;
