-- Catálogo por unidade. Preços são inteiros em centavos; não cria vendas.
CREATE TABLE public.food_product_permission (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL, user_id text NOT NULL,
  permission text NOT NULL CHECK (permission IN ('manage')),
  PRIMARY KEY (tenant_id,company_id,branch_id,user_id,permission),
  FOREIGN KEY (tenant_id,user_id,company_id) REFERENCES public.membership_company_scope(tenant_id,user_id,company_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,user_id,branch_id) REFERENCES public.membership_branch_scope(tenant_id,user_id,branch_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.food_product (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100 AND name=btrim(name)),
  description text NOT NULL DEFAULT '' CHECK (length(description)<=120 AND description=btrim(description)),
  category text NOT NULL CHECK (category IN ('Pizzas','Lanches','Porções','Bebidas','Sobremesas','Outros')),
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 1 AND 10000000),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 128),
  request_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_product_request_unique UNIQUE (tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX food_product_name_unique ON public.food_product(tenant_id,company_id,branch_id,lower(name));
--> statement-breakpoint
ALTER TABLE public.food_product ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_product FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_product_permission ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_product_permission FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_product_maintenance ON public.food_product FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_product_permission_maintenance ON public.food_product_permission FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_product_permission_self ON public.food_product_permission FOR SELECT TO planora_runtime
  USING (user_id=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_product_permission.tenant_id AND b.company_id=food_product_permission.company_id AND b.id=food_product_permission.branch_id));
--> statement-breakpoint
CREATE POLICY food_product_read ON public.food_product FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_product.tenant_id AND b.company_id=food_product.company_id AND b.id=food_product.branch_id));
--> statement-breakpoint
CREATE POLICY food_product_insert ON public.food_product FOR INSERT TO planora_runtime
  WITH CHECK (created_by=NULLIF(current_setting('planora.user_id',true),'') AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_product.tenant_id AND b.company_id=food_product.company_id AND b.id=food_product.branch_id)
    AND EXISTS (SELECT 1 FROM public.food_product_permission p WHERE p.tenant_id=food_product.tenant_id AND p.company_id=food_product.company_id AND p.branch_id=food_product.branch_id AND p.user_id=food_product.created_by AND p.permission='manage'));
--> statement-breakpoint
REVOKE ALL ON public.food_product,public.food_product_permission FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_product_permission TO planora_runtime;
--> statement-breakpoint
GRANT SELECT,INSERT ON public.food_product TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_lock_product_manage(p_tenant uuid,p_company uuid,p_branch uuid) RETURNS boolean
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
  PERFORM 1 FROM public.food_product_permission WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND user_id=actor AND permission='manage' FOR SHARE NOWAIT;
  RETURN FOUND;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_lock_product_manage(uuid,uuid,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_lock_product_manage(uuid,uuid,uuid) TO planora_runtime;
