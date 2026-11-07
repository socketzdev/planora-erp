DROP POLICY company_scope_self_read ON public.membership_company_scope;
--> statement-breakpoint
CREATE POLICY company_scope_self_read ON public.membership_company_scope FOR SELECT TO planora_runtime
  USING (user_id = NULLIF(current_setting('planora.user_id', true), '')
    AND tenant_id::text = NULLIF(current_setting('planora.tenant_id', true), '')
    AND EXISTS (SELECT 1 FROM public.tenant t JOIN public.tenant_membership m ON m.tenant_id = t.id
      WHERE t.id = membership_company_scope.tenant_id AND t.status = 'active' AND m.status = 'active'
        AND m.user_id = NULLIF(current_setting('planora.user_id', true), '')));
--> statement-breakpoint
DROP POLICY branch_scope_self_read ON public.membership_branch_scope;
--> statement-breakpoint
CREATE POLICY branch_scope_self_read ON public.membership_branch_scope FOR SELECT TO planora_runtime
  USING (user_id = NULLIF(current_setting('planora.user_id', true), '')
    AND tenant_id::text = NULLIF(current_setting('planora.tenant_id', true), '')
    AND EXISTS (SELECT 1 FROM public.membership_company_scope s
      WHERE s.tenant_id = membership_branch_scope.tenant_id AND s.user_id = membership_branch_scope.user_id
        AND s.company_id = membership_branch_scope.company_id));
