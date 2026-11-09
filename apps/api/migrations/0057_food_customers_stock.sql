-- Clientes e estoque por unidade. Nenhum valor é estimado: clientes são
-- cadastrados pelo operador e o estoque só muda por criação ou ajuste
-- registrado com motivo. O runtime não tem UPDATE/DELETE direto: ajustes
-- passam pela função `food_adjust_stock`.
CREATE TABLE public.food_customer (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100 AND name=btrim(name)),
  phone text NOT NULL DEFAULT '' CHECK (phone='' OR phone ~ '^\d{8,13}$'),
  notes text NOT NULL DEFAULT '' CHECK (length(notes)<=200 AND notes=btrim(notes)),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 128),
  request_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_customer_request_unique UNIQUE (tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_customer_name_idx ON public.food_customer(tenant_id,company_id,branch_id,lower(name));
--> statement-breakpoint
CREATE TABLE public.food_stock_item (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100 AND name=btrim(name)),
  unit text NOT NULL CHECK (unit IN ('un','kg','g','l','ml')),
  quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  min_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 128),
  request_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_stock_item_request_unique UNIQUE (tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX food_stock_item_name_unique ON public.food_stock_item(tenant_id,company_id,branch_id,lower(name));
--> statement-breakpoint
CREATE TABLE public.food_stock_movement (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(), item_id uuid NOT NULL,
  delta numeric(12,3) NOT NULL CHECK (delta <> 0),
  reason text NOT NULL CHECK (reason IN ('compra','consumo','perda','ajuste')),
  note text NOT NULL DEFAULT '' CHECK (length(note)<=120 AND note=btrim(note)),
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  FOREIGN KEY (tenant_id,company_id,branch_id,item_id) REFERENCES public.food_stock_item(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_stock_movement_item_idx ON public.food_stock_movement(tenant_id,company_id,branch_id,item_id,created_at DESC);
--> statement-breakpoint
ALTER TABLE public.food_customer ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_customer FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_stock_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_stock_item FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_stock_movement ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_stock_movement FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_customer_maintenance ON public.food_customer FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_stock_item_maintenance ON public.food_stock_item FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_stock_movement_maintenance ON public.food_stock_movement FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_customer_read ON public.food_customer FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_customer.tenant_id AND b.company_id=food_customer.company_id AND b.id=food_customer.branch_id));
--> statement-breakpoint
CREATE POLICY food_customer_insert ON public.food_customer FOR INSERT TO planora_runtime
  WITH CHECK (created_by=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_customer.tenant_id AND b.company_id=food_customer.company_id AND b.id=food_customer.branch_id)
    AND EXISTS (SELECT 1 FROM public.food_table_permission p WHERE p.tenant_id=food_customer.tenant_id AND p.company_id=food_customer.company_id AND p.branch_id=food_customer.branch_id AND p.user_id=food_customer.created_by AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_stock_item_read ON public.food_stock_item FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_stock_item.tenant_id AND b.company_id=food_stock_item.company_id AND b.id=food_stock_item.branch_id));
--> statement-breakpoint
CREATE POLICY food_stock_item_insert ON public.food_stock_item FOR INSERT TO planora_runtime
  WITH CHECK (created_by=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_stock_item.tenant_id AND b.company_id=food_stock_item.company_id AND b.id=food_stock_item.branch_id)
    AND EXISTS (SELECT 1 FROM public.food_table_permission p WHERE p.tenant_id=food_stock_item.tenant_id AND p.company_id=food_stock_item.company_id AND p.branch_id=food_stock_item.branch_id AND p.user_id=food_stock_item.created_by AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_stock_movement_read ON public.food_stock_movement FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_stock_movement.tenant_id AND b.company_id=food_stock_movement.company_id AND b.id=food_stock_movement.branch_id));
--> statement-breakpoint
REVOKE ALL ON public.food_customer,public.food_stock_item,public.food_stock_movement FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT,INSERT ON public.food_customer TO planora_runtime;
--> statement-breakpoint
GRANT SELECT,INSERT ON public.food_stock_item TO planora_runtime;
--> statement-breakpoint
GRANT SELECT ON public.food_stock_movement TO planora_runtime;
--> statement-breakpoint
-- Trava comum de gestão operacional por unidade: mesma verificação do
-- catálogo, porém usando a permissão de atendimento (garçom/gerente).
CREATE FUNCTION public.food_lock_service_manage(p_tenant uuid,p_company uuid,p_branch uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF session_user <> 'planora_runtime' OR actor IS NULL OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN false; END IF;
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
REVOKE ALL ON FUNCTION public.food_lock_service_manage(uuid,uuid,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_lock_service_manage(uuid,uuid,uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_update_customer(
  p_tenant uuid, p_company uuid, p_branch uuid, p_customer uuid,
  p_name text, p_phone text, p_notes text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE updated public.food_customer%ROWTYPE;
BEGIN
  IF NOT public.food_lock_service_manage(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  UPDATE public.food_customer
    SET name = p_name, phone = p_phone, notes = p_notes
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_customer
    RETURNING * INTO updated;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  RETURN jsonb_build_object('id', updated.id, 'name', updated.name, 'phone', updated.phone, 'notes', updated.notes);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_update_customer(uuid,uuid,uuid,uuid,text,text,text) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_update_customer(uuid,uuid,uuid,uuid,text,text,text) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_adjust_stock(
  p_tenant uuid, p_company uuid, p_branch uuid, p_item uuid,
  p_delta numeric, p_reason text, p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text; item public.food_stock_item%ROWTYPE; next_quantity numeric;
BEGIN
  IF p_delta = 0 OR p_delta::numeric(12,3) <> p_delta THEN
    RETURN jsonb_build_object('error', 'invalid_delta');
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('compra','consumo','perda','ajuste') THEN
    RETURN jsonb_build_object('error', 'invalid_reason');
  END IF;
  IF NOT public.food_lock_service_manage(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  actor := NULLIF(current_setting('planora.user_id',true),'');
  SELECT * INTO item FROM public.food_stock_item
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  next_quantity := item.quantity + p_delta;
  IF next_quantity < 0 THEN RETURN jsonb_build_object('error', 'insufficient'); END IF;
  UPDATE public.food_stock_item SET quantity = next_quantity
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
  INSERT INTO public.food_stock_movement (tenant_id,company_id,branch_id,item_id,delta,reason,note,actor)
    VALUES (p_tenant,p_company,p_branch,p_item,p_delta,p_reason,COALESCE(p_note,''),actor);
  RETURN jsonb_build_object('id', item.id, 'name', item.name, 'unit', item.unit,
    'quantity', next_quantity, 'minQuantity', item.min_quantity);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_adjust_stock(uuid,uuid,uuid,uuid,numeric,text,text) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_adjust_stock(uuid,uuid,uuid,uuid,numeric,text,text) TO planora_runtime;
