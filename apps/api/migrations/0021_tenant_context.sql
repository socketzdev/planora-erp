CREATE TABLE public.tenant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE public.tenant_membership (
  tenant_id uuid NOT NULL REFERENCES public.tenant(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);
--> statement-breakpoint
CREATE INDEX tenant_membership_user_idx ON public.tenant_membership(user_id, tenant_id);
--> statement-breakpoint
CREATE TABLE public.company (
  tenant_id uuid NOT NULL REFERENCES public.tenant(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  PRIMARY KEY (tenant_id, id)
);
--> statement-breakpoint
CREATE TABLE public.branch (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, company_id, id),
  FOREIGN KEY (tenant_id, company_id) REFERENCES public.company(tenant_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.membership_company_scope (
  tenant_id uuid NOT NULL,
  user_id text NOT NULL,
  company_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, user_id, company_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES public.tenant_membership(tenant_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, company_id) REFERENCES public.company(tenant_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.membership_branch_scope (
  tenant_id uuid NOT NULL,
  user_id text NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, user_id, branch_id),
  FOREIGN KEY (tenant_id, user_id, company_id) REFERENCES public.membership_company_scope(tenant_id, user_id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, company_id, branch_id) REFERENCES public.branch(tenant_id, company_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['tenant', 'tenant_membership', 'company', 'branch', 'membership_company_scope', 'membership_branch_scope'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY migration_maintenance ON public.%I FOR ALL TO planora_migration USING (true) WITH CHECK (true)', table_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, planora_runtime', table_name);
    EXECUTE format('GRANT SELECT ON public.%I TO planora_runtime', table_name);
  END LOOP;
END;
$$;
--> statement-breakpoint
CREATE POLICY membership_self_read ON public.tenant_membership FOR SELECT TO planora_runtime
  USING (user_id = NULLIF(current_setting('planora.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY company_scope_self_read ON public.membership_company_scope FOR SELECT TO planora_runtime
  USING (user_id = NULLIF(current_setting('planora.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY branch_scope_self_read ON public.membership_branch_scope FOR SELECT TO planora_runtime
  USING (user_id = NULLIF(current_setting('planora.user_id', true), ''));
--> statement-breakpoint
CREATE POLICY tenant_member_read ON public.tenant FOR SELECT TO planora_runtime
  USING (status = 'active' AND EXISTS (
    SELECT 1 FROM public.tenant_membership m
    WHERE m.tenant_id = tenant.id AND m.user_id = NULLIF(current_setting('planora.user_id', true), '') AND m.status = 'active'
  ));
--> statement-breakpoint
CREATE POLICY company_scope_read ON public.company FOR SELECT TO planora_runtime
  USING (tenant_id::text = NULLIF(current_setting('planora.tenant_id', true), '')
    AND EXISTS (SELECT 1 FROM public.tenant t JOIN public.tenant_membership m ON m.tenant_id = t.id
      WHERE t.id = company.tenant_id AND t.status = 'active' AND m.status = 'active'
        AND m.user_id = NULLIF(current_setting('planora.user_id', true), ''))
    AND EXISTS (SELECT 1 FROM public.membership_company_scope s
      WHERE s.tenant_id = company.tenant_id AND s.company_id = company.id
        AND s.user_id = NULLIF(current_setting('planora.user_id', true), '')));
--> statement-breakpoint
CREATE POLICY branch_scope_read ON public.branch FOR SELECT TO planora_runtime
  USING (tenant_id::text = NULLIF(current_setting('planora.tenant_id', true), '')
    AND EXISTS (SELECT 1 FROM public.company c WHERE c.tenant_id = branch.tenant_id AND c.id = branch.company_id)
    AND EXISTS (SELECT 1 FROM public.membership_branch_scope s
      WHERE s.tenant_id = branch.tenant_id AND s.company_id = branch.company_id AND s.branch_id = branch.id
        AND s.user_id = NULLIF(current_setting('planora.user_id', true), '')));
