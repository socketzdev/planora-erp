-- Cadastro de mesas: não representa ocupação, comandas, pedidos ou pagamentos.
CREATE FUNCTION public.food_company_enabled(p_tenant uuid, p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE(p_tenant::text = NULLIF(current_setting('planora.tenant_id', true), '') AND EXISTS (
    SELECT 1 FROM public.company_profile p
    JOIN public.tenant t ON t.id=p.tenant_id AND t.status='active'
    JOIN public.tenant_membership m ON m.tenant_id=t.id AND m.status='active'
      AND m.user_id=NULLIF(current_setting('planora.user_id', true), '')
    JOIN public.membership_company_scope s ON s.tenant_id=m.tenant_id AND s.user_id=m.user_id AND s.company_id=p.company_id
    WHERE p.tenant_id=p_tenant AND p.company_id=p_company AND p.ecosystem_id='food'
  ), false);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_company_enabled(uuid,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_company_enabled(uuid,uuid) TO planora_runtime;
--> statement-breakpoint
CREATE TABLE public.food_table_permission (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  user_id text NOT NULL,
  permission text NOT NULL CHECK (permission IN ('manage')),
  PRIMARY KEY (tenant_id,company_id,branch_id,user_id,permission),
  FOREIGN KEY (tenant_id,user_id,company_id) REFERENCES public.membership_company_scope(tenant_id,user_id,company_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,user_id,branch_id) REFERENCES public.membership_branch_scope(tenant_id,user_id,branch_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.food_table (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60 AND name=btrim(name)),
  area text NOT NULL CHECK (length(btrim(area)) BETWEEN 1 AND 60 AND area=btrim(area)),
  capacity integer CHECK (capacity BETWEEN 1 AND 30),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 128),
  request_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_table_request_unique UNIQUE (tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX food_table_name_unique ON public.food_table(tenant_id,company_id,branch_id,lower(area),lower(name));
--> statement-breakpoint
ALTER TABLE public.food_table ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_table FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_table_permission ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_table_permission FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_table_maintenance ON public.food_table FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_table_permission_maintenance ON public.food_table_permission FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_table_permission_self ON public.food_table_permission FOR SELECT TO planora_runtime
  USING (user_id=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_table_permission.tenant_id AND b.company_id=food_table_permission.company_id AND b.id=food_table_permission.branch_id));
--> statement-breakpoint
CREATE POLICY food_table_read ON public.food_table FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_table.tenant_id AND b.company_id=food_table.company_id AND b.id=food_table.branch_id));
--> statement-breakpoint
CREATE POLICY food_table_insert ON public.food_table FOR INSERT TO planora_runtime
  WITH CHECK (created_by=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_table.tenant_id AND b.company_id=food_table.company_id AND b.id=food_table.branch_id)
    AND EXISTS (SELECT 1 FROM public.food_table_permission p WHERE p.tenant_id=food_table.tenant_id AND p.company_id=food_table.company_id AND p.branch_id=food_table.branch_id AND p.user_id=food_table.created_by AND p.permission='manage'));
--> statement-breakpoint
REVOKE ALL ON public.food_table,public.food_table_permission FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_table_permission TO planora_runtime;
--> statement-breakpoint
GRANT SELECT,INSERT ON public.food_table TO planora_runtime;
