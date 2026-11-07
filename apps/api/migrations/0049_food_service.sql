-- Atendimento de mesas: sessões, comandas e itens, integrados à cozinha.
-- O estado da mesa muda apenas pelas funções abaixo; o cliente nunca envia status.

ALTER TABLE public.food_table
  ADD COLUMN status text NOT NULL DEFAULT 'free'
    CONSTRAINT food_table_status_check CHECK (status IN ('free','occupied','awaiting_bill','cleaning','blocked'));
--> statement-breakpoint
CREATE TABLE public.food_table_session (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL,
  opened_by text NOT NULL CHECK (length(opened_by) BETWEEN 1 AND 128) REFERENCES public."user"(id) ON DELETE CASCADE,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  party_size integer CHECK (party_size BETWEEN 1 AND 30),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 300 AND notes !~ '[[:cntrl:]]'),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','awaiting_bill','closed')),
  request_key uuid NOT NULL,
  PRIMARY KEY (tenant_id, company_id, branch_id, id),
  CONSTRAINT food_table_session_request_unique UNIQUE (tenant_id, company_id, branch_id, opened_by, request_key),
  FOREIGN KEY (tenant_id, company_id, branch_id, table_id)
    REFERENCES public.food_table(tenant_id, company_id, branch_id, id) ON DELETE CASCADE,
  CHECK ((state = 'closed') = (closed_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX food_table_session_one_active ON public.food_table_session (tenant_id, company_id, branch_id, table_id)
  WHERE state IN ('open', 'awaiting_bill');
--> statement-breakpoint
CREATE TABLE public.food_session_item (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents BETWEEN 1 AND 10000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 200 AND notes !~ '[[:cntrl:]]'),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','sent','preparing','ready','delivered','cancelled')),
  request_key uuid NOT NULL,
  added_by text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sent_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  PRIMARY KEY (tenant_id, company_id, branch_id, id),
  CONSTRAINT food_session_item_request_unique UNIQUE (tenant_id, company_id, branch_id, session_id, added_by, request_key),
  FOREIGN KEY (tenant_id, company_id, branch_id, session_id)
    REFERENCES public.food_table_session(tenant_id, company_id, branch_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, company_id, branch_id, product_id)
    REFERENCES public.food_product(tenant_id, company_id, branch_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX food_session_item_session_idx ON public.food_session_item (tenant_id, company_id, branch_id, session_id);
--> statement-breakpoint
CREATE TABLE public.food_session_event (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('opened','item_added','item_updated','item_removed','items_sent','item_preparing','item_ready','item_delivered','item_cancelled','bill_requested')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (tenant_id, company_id, branch_id, id),
  FOREIGN KEY (tenant_id, company_id, branch_id, session_id)
    REFERENCES public.food_table_session(tenant_id, company_id, branch_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_session_event_session_idx ON public.food_session_event (tenant_id, company_id, branch_id, session_id, at);
--> statement-breakpoint
ALTER TABLE public.food_table_session ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_table_session FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_session_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_session_item FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_session_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_session_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_session_maintenance ON public.food_table_session FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_session_item_maintenance ON public.food_session_item FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_session_event_maintenance ON public.food_session_event FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_table_session_read ON public.food_table_session FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id = food_table_session.tenant_id AND b.company_id = food_table_session.company_id AND b.id = food_table_session.branch_id));
--> statement-breakpoint
CREATE POLICY food_session_item_read ON public.food_session_item FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id = food_session_item.tenant_id AND b.company_id = food_session_item.company_id AND b.id = food_session_item.branch_id));
--> statement-breakpoint
CREATE POLICY food_session_event_read ON public.food_session_event FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id = food_session_event.tenant_id AND b.company_id = food_session_event.company_id AND b.id = food_session_event.branch_id));
--> statement-breakpoint
REVOKE ALL ON public.food_table_session, public.food_session_item, public.food_session_event
  FROM PUBLIC, planora_runtime, planora_control, planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_table_session, public.food_session_item, public.food_session_event TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_session_lock(p_tenant uuid, p_company uuid, p_branch uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id', true), '');
BEGIN
  IF session_user <> 'planora_runtime' OR actor IS NULL
     OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id', true), '') THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant t WHERE t.id = p_tenant AND t.status = 'active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant_membership m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND m.status = 'active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_company_scope s WHERE s.tenant_id = p_tenant AND s.company_id = p_company AND s.user_id = actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.branch b WHERE b.tenant_id = p_tenant AND b.company_id = p_company AND b.id = p_branch FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_branch_scope s WHERE s.tenant_id = p_tenant AND s.company_id = p_company AND s.branch_id = p_branch AND s.user_id = actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.company_profile p WHERE p.tenant_id = p_tenant AND p.company_id = p_company AND p.ecosystem_id = 'food' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.food_table_permission p WHERE p.tenant_id = p_tenant AND p.company_id = p_company AND p.branch_id = p_branch AND p.user_id = actor AND p.permission = 'manage' FOR SHARE NOWAIT;
  RETURN FOUND;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_session_lock(uuid, uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_session_lock(uuid, uuid, uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_session_insert_event(
  p_tenant uuid, p_company uuid, p_branch uuid, p_session uuid, p_actor text, p_event text, p_details jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  INSERT INTO public.food_session_event (tenant_id, company_id, branch_id, session_id, actor, event, details)
    VALUES (p_tenant, p_company, p_branch, p_session, p_actor, p_event, COALESCE(p_details, '{}'::jsonb));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_session_insert_event(uuid, uuid, uuid, uuid, text, text, jsonb) FROM PUBLIC, planora_control, planora_worker, planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_open_table_session(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid,
  p_party_size integer, p_notes text, p_request_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  table_row public.food_table%ROWTYPE; existing public.food_table_session%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_party_size IS NOT NULL AND (p_party_size < 1 OR p_party_size > 30) THEN
    RAISE EXCEPTION 'invalid party size' USING ERRCODE = '22023';
  END IF;
  IF p_notes IS NULL THEN p_notes := ''; END IF;
  IF length(p_notes) > 300 OR p_notes ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'invalid notes' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO table_row FROM public.food_table
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  SELECT * INTO existing FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch
      AND opened_by = actor AND request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('session', jsonb_build_object(
      'id', existing.id, 'state', existing.state, 'openedAt', existing.opened_at,
      'partySize', existing.party_size, 'notes', existing.notes), 'replayed', true);
  END IF;
  IF table_row.status <> 'free' THEN
    RETURN jsonb_build_object('error', 'table_unavailable', 'status', table_row.status);
  END IF;
  INSERT INTO public.food_table_session (tenant_id, company_id, branch_id, table_id, opened_by, party_size, notes, request_key)
    VALUES (p_tenant, p_company, p_branch, p_table, actor, p_party_size, btrim(p_notes), p_request_key)
    RETURNING * INTO existing;
  UPDATE public.food_table SET status = 'occupied'
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_table;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, existing.id, actor, 'opened',
    jsonb_build_object('partySize', existing.party_size));
  RETURN jsonb_build_object('session', jsonb_build_object(
    'id', existing.id, 'state', existing.state, 'openedAt', existing.opened_at,
    'partySize', existing.party_size, 'notes', existing.notes), 'replayed', false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_open_table_session(uuid, uuid, uuid, uuid, integer, text, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_open_table_session(uuid, uuid, uuid, uuid, integer, text, uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_add_session_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid,
  p_product uuid, p_quantity integer, p_notes text, p_request_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id', true), '');
  session_row public.food_table_session%ROWTYPE; product_row public.food_product%ROWTYPE;
  item public.food_session_item%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 99 THEN
    RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023';
  END IF;
  IF p_notes IS NULL THEN p_notes := ''; END IF;
  IF length(p_notes) > 200 OR p_notes ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'invalid notes' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state <> 'open' THEN RETURN jsonb_build_object('error', 'session_closed', 'state', session_row.state); END IF;
  SELECT * INTO product_row FROM public.food_product
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_product;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  INSERT INTO public.food_session_item (tenant_id, company_id, branch_id, session_id, product_id, name, unit_price_cents, quantity, notes, added_by, request_key)
    VALUES (p_tenant, p_company, p_branch, p_session, p_product, product_row.name, product_row.price_cents, p_quantity, btrim(p_notes), actor, p_request_key)
    ON CONFLICT DO NOTHING
    RETURNING * INTO item;
  IF item.id IS NULL THEN
    SELECT * INTO item FROM public.food_session_item
      WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch
        AND session_id = p_session AND added_by = actor AND request_key = p_request_key;
    IF item.product_id IS DISTINCT FROM p_product OR item.quantity IS DISTINCT FROM p_quantity OR item.notes IS DISTINCT FROM btrim(p_notes) THEN
      RETURN jsonb_build_object('error', 'idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('item', jsonb_build_object(
      'id', item.id, 'productId', item.product_id, 'name', item.name,
      'unitPriceCents', item.unit_price_cents, 'quantity', item.quantity, 'notes', item.notes, 'state', item.state), 'replayed', true);
  END IF;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session, actor, 'item_added',
    jsonb_build_object('itemId', item.id, 'quantity', item.quantity));
  RETURN jsonb_build_object('item', jsonb_build_object(
    'id', item.id, 'productId', item.product_id, 'name', item.name,
    'unitPriceCents', item.unit_price_cents, 'quantity', item.quantity, 'notes', item.notes, 'state', item.state), 'replayed', false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_add_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer, text, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_add_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer, text, uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_update_session_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid, p_quantity integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  IF p_quantity < 1 OR p_quantity > 99 THEN RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023'; END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF item.state <> 'draft' THEN RETURN 'not_draft'; END IF;
  UPDATE public.food_session_item SET quantity = p_quantity WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''), 'item_updated', jsonb_build_object('itemId', p_item, 'quantity', p_quantity));
  RETURN 'updated';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_update_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_update_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_remove_session_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF item.state <> 'draft' THEN RETURN 'not_draft'; END IF;
  DELETE FROM public.food_session_item WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''), 'item_removed', jsonb_build_object('itemId', p_item));
  RETURN 'removed';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_remove_session_item(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_remove_session_item(uuid, uuid, uuid, uuid, uuid, uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_send_session_items(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE session_row public.food_table_session%ROWTYPE; sent_count integer := 0;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state <> 'open' THEN RETURN jsonb_build_object('error', 'session_closed', 'state', session_row.state); END IF;
  UPDATE public.food_session_item SET state = 'sent', sent_at = clock_timestamp()
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND session_id = p_session AND state = 'draft';
  GET DIAGNOSTICS sent_count = ROW_COUNT;
  IF sent_count > 0 THEN
    PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
      NULLIF(current_setting('planora.user_id', true), ''), 'items_sent', jsonb_build_object('sent', sent_count));
  END IF;
  RETURN jsonb_build_object('sent', sent_count);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_send_session_items(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_send_session_items(uuid, uuid, uuid, uuid, uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_advance_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid, p_action text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE; transitioned boolean := false;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  IF p_action NOT IN ('preparing', 'ready', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i, s;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF p_action = 'preparing' AND item.state = 'sent' THEN
    UPDATE public.food_session_item SET state = 'preparing' WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'ready' AND item.state IN ('sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'ready', ready_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'delivered' AND item.state = 'ready' THEN
    UPDATE public.food_session_item SET state = 'delivered', delivered_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'cancelled' AND item.state IN ('draft', 'sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'cancelled', cancelled_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  END IF;
  IF NOT transitioned THEN RETURN 'invalid'; END IF;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''),
    CASE p_action WHEN 'preparing' THEN 'item_preparing' WHEN 'ready' THEN 'item_ready' WHEN 'delivered' THEN 'item_delivered' ELSE 'item_cancelled' END,
    jsonb_build_object('itemId', p_item));
  RETURN 'advanced';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_advance_item(uuid, uuid, uuid, uuid, uuid, uuid, text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_advance_item(uuid, uuid, uuid, uuid, uuid, uuid, text) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_request_bill(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE session_row public.food_table_session%ROWTYPE; total_cents bigint; item_count bigint;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_session AND table_id = p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF session_row.state = 'closed' THEN RETURN jsonb_build_object('error', 'session_closed'); END IF;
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
