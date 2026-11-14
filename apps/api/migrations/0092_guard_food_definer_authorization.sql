-- Security-definer functions run as migration owner and can bypass FORCE RLS.
-- Every high-impact Food authorization entrypoint therefore must verify the
-- caller's active Better Auth session binding before looking up permissions.
-- Existing ACLs/return types stay unchanged via CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION public.food_company_enabled(p_tenant uuid, p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE(public.planora_runtime_session_valid() AND p_tenant::text = NULLIF(current_setting('planora.tenant_id', true), '') AND EXISTS (
    SELECT 1 FROM public.company_profile p
    JOIN public.tenant t ON t.id=p.tenant_id AND t.status='active'
    JOIN public.tenant_membership m ON m.tenant_id=t.id AND m.status='active'
      AND m.user_id=NULLIF(current_setting('planora.user_id', true), '')
    JOIN public.membership_company_scope s ON s.tenant_id=m.tenant_id AND s.user_id=m.user_id AND s.company_id=p.company_id
    WHERE p.tenant_id=p_tenant AND p.company_id=p_company AND p.ecosystem_id='food'
  ), false);
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_lock_table_manage(p_tenant uuid, p_company uuid, p_branch uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF NOT public.planora_runtime_session_valid() OR actor IS NULL OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN false; END IF;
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
CREATE OR REPLACE FUNCTION public.food_lock_product_manage(p_tenant uuid,p_company uuid,p_branch uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF NOT public.planora_runtime_session_valid() OR actor IS NULL OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN false; END IF;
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
CREATE OR REPLACE FUNCTION public.food_session_lock(p_tenant uuid, p_company uuid, p_branch uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id', true), '');
BEGIN
  IF NOT public.planora_runtime_session_valid() OR actor IS NULL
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
  -- Um garçom somente atende suas unidades autorizadas; um gerente continua
  -- usando a permissão preexistente de gerenciamento.
  PERFORM 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company AND a.branch_id=p_branch
      AND a.user_id=actor AND a.role='waiter' FOR SHARE NOWAIT;
  IF FOUND THEN RETURN true; END IF;
  PERFORM 1 FROM public.food_table_permission p
    WHERE p.tenant_id=p_tenant AND p.company_id=p_company AND p.branch_id=p_branch
      AND p.user_id=actor AND p.permission='manage' FOR SHARE NOWAIT;
  RETURN FOUND;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_lock_service_manage(p_tenant uuid,p_company uuid,p_branch uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF NOT public.planora_runtime_session_valid() OR actor IS NULL OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN false; END IF;
  -- Explicit waiter assignments take precedence over old manager privileges.
  IF EXISTS(SELECT 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company AND a.user_id=actor AND a.role='waiter'
    FOR SHARE NOWAIT) THEN RETURN false; END IF;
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
