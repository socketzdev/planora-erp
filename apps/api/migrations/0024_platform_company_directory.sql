-- Existing rows keep an unknown creation time; new companies receive their actual insertion time.
ALTER TABLE public.company ADD COLUMN created_at timestamptz;
--> statement-breakpoint
ALTER TABLE public.company ALTER COLUMN created_at SET DEFAULT clock_timestamp();
--> statement-breakpoint
CREATE INDEX company_platform_name_idx ON public.company (lower(name) text_pattern_ops, tenant_id, id);
--> statement-breakpoint
CREATE INDEX company_platform_order_idx ON public.company (lower(name), tenant_id, id);
--> statement-breakpoint
CREATE TABLE public.platform_company_access_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  session_id text NOT NULL,
  event text NOT NULL CHECK (event IN ('company_directory_viewed', 'company_metrics_viewed')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.platform_company_access_audit FROM PUBLIC, planora_runtime;
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de consulta ao diretório de empresas.', true);
  INSERT INTO public.platform_permission (code, description)
    VALUES ('platform.companies.read', 'Consultar o diretório de empresas da plataforma');
  INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES
    ('platform_admin', 'platform.companies.read'), ('commercial_admin', 'platform.companies.read');
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.check_platform_company_access(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE current_grant uuid; current_mfa uuid; current_roles text;
BEGIN
  IF session_user <> 'planora_control' OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = session_user AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND NOT pg_has_role(session_user, 'planora_migration', 'MEMBER')
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles elevated WHERE (elevated.rolsuper OR elevated.rolbypassrls) AND pg_has_role(session_user, elevated.oid, 'MEMBER'))
  ) THEN RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501'; END IF;

  SELECT a.grant_id, u.mfa_generation INTO current_grant, current_mfa
    FROM public.platform_administrator a JOIN public."user" u ON u.id = a.user_id
    WHERE a.user_id = p_actor AND a.enabled AND u."twoFactorEnabled"
      AND EXISTS (SELECT 1 FROM public."twoFactor" f WHERE f."userId" = u.id AND f.verified)
    FOR SHARE OF a, u NOWAIT;
  IF NOT FOUND OR current_grant IS DISTINCT FROM p_grant OR current_mfa IS DISTINCT FROM p_mfa THEN
    RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.session s WHERE s.id = p_session AND s."userId" = p_actor AND s."expiresAt" > clock_timestamp() FOR SHARE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501'; END IF;

  -- NOWAIT avoids a lock-order deadlock with concurrent policy updates.
  PERFORM r.id FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id = ar.role_id
    WHERE ar.user_id = p_actor ORDER BY r.id FOR SHARE OF r NOWAIT;
  SELECT COALESCE(json_agg(json_build_array(r.id, r.policy_generation::text) ORDER BY r.id)::text, '[]') INTO current_roles
    FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id = ar.role_id WHERE ar.user_id = p_actor;
  IF current_roles IS DISTINCT FROM p_roles OR NOT EXISTS (
    SELECT 1 FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id = ar.role_id AND NOT r.recovery_only
      JOIN public.platform_role_permission rp ON rp.role_id = r.id
      WHERE ar.user_id = p_actor AND rp.permission_code = 'platform.companies.read'
  ) THEN RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501'; END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.check_platform_company_access(text, text, uuid, uuid, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_page(
  p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text, p_search text,
  p_after_tenant uuid, p_after_company uuid, p_limit integer
) RETURNS TABLE(company_id uuid, tenant_id uuid, company_name text, tenant_status text, company_created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE anchor_name text;
BEGIN
  PERFORM public.check_platform_company_access(p_actor, p_session, p_grant, p_mfa, p_roles);
  IF p_search IS NULL OR length(p_search) > 100 OR p_limit IS NULL OR p_limit < 1 OR p_limit > 51 OR
     ((p_after_tenant IS NULL) <> (p_after_company IS NULL)) THEN
    RAISE EXCEPTION 'invalid company query' USING ERRCODE = '22023';
  END IF;
  IF p_after_tenant IS NOT NULL THEN
    SELECT c.name INTO anchor_name FROM public.company c WHERE c.tenant_id = p_after_tenant AND c.id = p_after_company;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid company cursor' USING ERRCODE = '22023'; END IF;
  END IF;
  INSERT INTO public.platform_company_access_audit (actor_user_id, session_id, event) VALUES (p_actor, p_session, 'company_directory_viewed');
  RETURN QUERY SELECT c.id, c.tenant_id, c.name, t.status, c.created_at
    FROM public.company c JOIN public.tenant t ON t.id = c.tenant_id
    WHERE lower(c.name) LIKE replace(replace(replace(lower(p_search), chr(92), chr(92)||chr(92)), '%', chr(92)||'%'), '_', chr(92)||'_') || '%' ESCAPE chr(92)
      AND (anchor_name IS NULL OR (lower(c.name), c.tenant_id, c.id) > (lower(anchor_name), p_after_tenant, p_after_company))
    ORDER BY lower(c.name), c.tenant_id, c.id LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_page(text, text, uuid, uuid, text, text, uuid, uuid, integer) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_page(text, text, uuid, uuid, text, text, uuid, uuid, integer) TO planora_control;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_total(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE total text;
BEGIN
  PERFORM public.check_platform_company_access(p_actor, p_session, p_grant, p_mfa, p_roles);
  INSERT INTO public.platform_company_access_audit (actor_user_id, session_id, event) VALUES (p_actor, p_session, 'company_metrics_viewed');
  SELECT count(*)::text INTO total FROM public.company;
  RETURN total;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_total(text, text, uuid, uuid, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_total(text, text, uuid, uuid, text) TO planora_control;
