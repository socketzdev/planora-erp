-- Taxa de serviço configurável por unidade. Nenhum percentual é inventado:
-- o padrão é 0 (a conta soma apenas os itens). O percentual (0–20) é definido
-- por um operador com permissão de gerenciamento e entra de forma real no
-- total da comanda, na conta pedida e no fechamento/pagamento registrado.
CREATE TABLE public.food_branch_config (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  service_fee_percent smallint NOT NULL DEFAULT 0 CHECK (service_fee_percent >= 0 AND service_fee_percent <= 20),
  updated_by text REFERENCES public."user"(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, company_id, branch_id)
);
--> statement-breakpoint
ALTER TABLE public.food_branch_config ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_branch_config FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_branch_config_maintenance ON public.food_branch_config FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_branch_config_read ON public.food_branch_config FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id = food_branch_config.tenant_id AND b.company_id = food_branch_config.company_id AND b.id = food_branch_config.branch_id));
--> statement-breakpoint
REVOKE ALL ON public.food_branch_config FROM PUBLIC, planora_runtime, planora_control, planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_branch_config TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_set_service_fee(
  p_tenant uuid, p_company uuid, p_branch uuid, p_percent integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN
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
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_set_service_fee(uuid, uuid, uuid, integer) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_set_service_fee(uuid, uuid, uuid, integer) TO planora_runtime;
--> statement-breakpoint
ALTER TABLE public.food_payment ADD COLUMN fee_cents bigint NOT NULL DEFAULT 0 CHECK (fee_cents >= 0);
--> statement-breakpoint
-- Arredondamento da taxa: meio centavo para cima ((itens × % + 50) ÷ 100 int).
-- A mesma regra é aplicada na leitura pela API; não deve ser alterada em só um lado.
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
  fee_cents := (total_cents * fee_percent + 50) / 100;
  RETURN jsonb_build_object('state', 'awaiting_bill', 'itemCents', total_cents, 'feeCents', fee_cents,
    'totalCents', total_cents + fee_cents, 'serviceFeePercent', fee_percent, 'itemCount', item_count);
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
    jsonb_build_object('method', p_method, 'amountCents', payable, 'itemCents', item_total, 'feeCents', fee_cents));
  RETURN jsonb_build_object('state', 'closed', 'amountCents', payable, 'feeCents', fee_cents, 'method', p_method, 'replayed', false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_close_session(uuid, uuid, uuid, uuid, uuid, text) TO planora_runtime;
