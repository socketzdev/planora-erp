-- Defence in depth: raw SELECT of cash tables must not expose money to waiter.
-- HTTP authorization alone is insufficient when using a shared runtime DB role.
CREATE FUNCTION public.food_cash_read_allowed(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.food_financial_manager_only(p_tenant,p_company,p_branch);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_read_allowed(uuid,uuid,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_cash_read_allowed(uuid,uuid,uuid) TO planora_runtime;
--> statement-breakpoint
DROP POLICY food_cash_shift_read ON public.food_cash_shift;
CREATE POLICY food_cash_shift_read ON public.food_cash_shift FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
   AND public.food_cash_read_allowed(tenant_id,company_id,branch_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
     WHERE m.tenant_id=food_cash_shift.tenant_id
       AND m.company_id=food_cash_shift.company_id AND m.branch_id=food_cash_shift.branch_id
       AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
DROP POLICY food_cash_shift_movement_read ON public.food_cash_shift_movement;
CREATE POLICY food_cash_shift_movement_read ON public.food_cash_shift_movement FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
   AND public.food_cash_read_allowed(tenant_id,company_id,branch_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
     WHERE m.tenant_id=food_cash_shift_movement.tenant_id
       AND m.company_id=food_cash_shift_movement.company_id AND m.branch_id=food_cash_shift_movement.branch_id
       AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
DROP POLICY food_cash_shift_tender_read ON public.food_cash_shift_tender;
CREATE POLICY food_cash_shift_tender_read ON public.food_cash_shift_tender FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
   AND public.food_cash_read_allowed(tenant_id,company_id,branch_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
     WHERE m.tenant_id=food_cash_shift_tender.tenant_id
       AND m.company_id=food_cash_shift_tender.company_id AND m.branch_id=food_cash_shift_tender.branch_id
       AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
