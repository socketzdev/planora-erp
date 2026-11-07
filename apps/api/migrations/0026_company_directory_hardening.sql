-- Refuse control credentials that can also impersonate identity or read domain data.
CREATE OR REPLACE FUNCTION public.check_platform_company_access(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE current_grant uuid; current_mfa uuid; current_roles text;
BEGIN
  IF session_user <> 'planora_control' OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles member
    WHERE pg_has_role(session_user, member.oid, 'MEMBER') AND (
      member.rolsuper OR member.rolbypassrls OR member.rolcreatedb OR member.rolcreaterole OR member.rolreplication
      OR member.rolname IN ('planora_runtime', 'planora_migration', 'pg_read_all_data', 'pg_write_all_data')
      OR has_schema_privilege(member.oid, 'public', 'CREATE')
      OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND (has_table_privilege(member.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_any_column_privilege(member.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
      )
    )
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
CREATE INDEX company_platform_recent_idx ON public.company ((COALESCE(created_at, '-infinity'::timestamptz)) DESC, tenant_id, id);
--> statement-breakpoint
DROP FUNCTION public.platform_company_page(text, text, uuid, uuid, text, text, uuid, uuid, integer);
--> statement-breakpoint
CREATE FUNCTION public.platform_company_page(
  p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text, p_search text,
  p_after_created text, p_after_tenant uuid, p_after_company uuid, p_limit integer
) RETURNS TABLE(company_id uuid, tenant_id uuid, company_name text, tenant_status text, company_created_at timestamptz, company_cursor_created_at text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE after_created timestamptz;
BEGIN
  PERFORM public.check_platform_company_access(p_actor, p_session, p_grant, p_mfa, p_roles);
  IF p_search IS NULL OR length(p_search) > 100 OR p_limit IS NULL OR p_limit < 1 OR p_limit > 51 OR
     num_nonnulls(p_after_created, p_after_tenant, p_after_company) NOT IN (0, 3) OR
     (p_after_created IS NOT NULL AND (length(p_after_created) > 64 OR p_after_created !~ '^[0-9A-Za-z: .+\-]+$')) THEN
    RAISE EXCEPTION 'invalid company query' USING ERRCODE = '22023';
  END IF;
  IF p_after_created IS NOT NULL THEN after_created := p_after_created::timestamptz; END IF;
  INSERT INTO public.platform_company_access_audit (actor_user_id, session_id, event) VALUES (p_actor, p_session, 'company_directory_viewed');
  RETURN QUERY SELECT c.id, c.tenant_id, c.name, t.status, c.created_at,
      COALESCE(c.created_at, '-infinity'::timestamptz)::text
    FROM public.company c JOIN public.tenant t ON t.id = c.tenant_id
    WHERE lower(c.name) LIKE replace(replace(replace(lower(p_search), chr(92), chr(92)||chr(92)), '%', chr(92)||'%'), '_', chr(92)||'_') || '%' ESCAPE chr(92)
      AND (after_created IS NULL OR COALESCE(c.created_at, '-infinity'::timestamptz) < after_created
        OR (COALESCE(c.created_at, '-infinity'::timestamptz) = after_created AND (c.tenant_id, c.id) > (p_after_tenant, p_after_company)))
    ORDER BY COALESCE(c.created_at, '-infinity'::timestamptz) DESC, c.tenant_id, c.id LIMIT p_limit;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_page(text, text, uuid, uuid, text, text, text, uuid, uuid, integer) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_page(text, text, uuid, uuid, text, text, text, uuid, uuid, integer) TO planora_control;
