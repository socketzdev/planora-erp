-- Mantém o vínculo e a permissão válidos até a conclusão do cadastro.
CREATE FUNCTION public.food_lock_table_manage(p_tenant uuid, p_company uuid, p_branch uuid) RETURNS boolean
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
REVOKE ALL ON FUNCTION public.food_lock_table_manage(uuid,uuid,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_lock_table_manage(uuid,uuid,uuid) TO planora_runtime;
