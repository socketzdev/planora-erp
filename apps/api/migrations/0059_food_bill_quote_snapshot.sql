-- Congela a taxa de serviço e os itens ao solicitar a conta (C22).
-- Sessões antigas aguardando conta são inicializadas a partir da configuração no instante da migração.
ALTER TABLE public.food_table_session
  ADD COLUMN bill_fee_percent smallint CHECK (bill_fee_percent BETWEEN 0 AND 20),
  ADD COLUMN bill_item_cents bigint CHECK (bill_item_cents >= 0),
  ADD CONSTRAINT food_bill_quote_pair CHECK ((bill_fee_percent IS NULL) = (bill_item_cents IS NULL));
--> statement-breakpoint
UPDATE public.food_table_session s
  SET bill_fee_percent = COALESCE((SELECT c.service_fee_percent FROM public.food_branch_config c
          WHERE c.tenant_id=s.tenant_id AND c.company_id=s.company_id AND c.branch_id=s.branch_id), 0),
      bill_item_cents = COALESCE((SELECT SUM(i.unit_price_cents * i.quantity) FROM public.food_session_item i
          WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id
            AND i.session_id=s.id AND i.state<>'cancelled'), 0)
  WHERE s.state='awaiting_bill';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_set_session_fee_waiver(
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
  IF session_row.bill_fee_percent IS NULL THEN
    SELECT COALESCE(c.service_fee_percent, 0)::smallint INTO fee_percent
      FROM public.food_branch_config c
      WHERE c.tenant_id = p_tenant AND c.company_id = p_company AND c.branch_id = p_branch;
    fee_percent := COALESCE(fee_percent, 0);
    UPDATE public.food_table_session SET bill_fee_percent = fee_percent, bill_item_cents = total_cents
      WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session;
  ELSE
    fee_percent := session_row.bill_fee_percent;
    total_cents := session_row.bill_item_cents;
  END IF;
  -- A taxa base é congelada ao pedir a conta. A dispensa explícita continua possível.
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
