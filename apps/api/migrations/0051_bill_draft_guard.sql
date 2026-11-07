-- A conta não pode ser solicitada com itens ainda não enviados à cozinha:
-- eles não entrariam no total nem chegariam à produção.
CREATE OR REPLACE FUNCTION public.food_request_bill(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE session_row public.food_table_session%ROWTYPE; total_cents bigint; item_count bigint; pending integer;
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
  RETURN jsonb_build_object('state', 'awaiting_bill', 'totalCents', total_cents, 'itemCount', item_count);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_request_bill(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_request_bill(uuid, uuid, uuid, uuid, uuid) TO planora_runtime;
