-- A cancelled key is a durable tombstone: even a delayed original request must
-- observe the conflict and cannot create or edit a company afterwards.
ALTER TABLE public.platform_company_request ADD COLUMN cancelled_at timestamptz;
--> statement-breakpoint
ALTER TABLE public.platform_company_update_request ADD COLUMN cancelled_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_attempt(p_assertion text, p_signature text, p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  payload jsonb; assertion jsonb; kind text; operation text; target_key uuid; actor text; permission text;
  found_tenant uuid; found_company uuid; found_version integer; cancelled timestamptz; exists_record boolean;
BEGIN
  BEGIN payload := p_payload::jsonb; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'access denied' USING ERRCODE='42501'; END;
  kind := payload->>'kind'; operation := payload->>'operation';
  IF COALESCE(kind,'') NOT IN ('create','update') OR COALESCE(operation,'') NOT IN ('status','cancel') OR
     COALESCE(payload->>'key','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'access denied' USING ERRCODE='42501';
  END IF;
  permission := CASE kind WHEN 'create' THEN 'platform.companies.create' ELSE 'platform.companies.edit' END;
  assertion := public.verify_platform_company_request(p_assertion,p_signature,p_payload,'company.attempt',permission);
  IF lower(assertion->>'key') IS DISTINCT FROM lower(payload->>'key') THEN RAISE EXCEPTION 'access denied' USING ERRCODE='42501'; END IF;
  actor := assertion->>'actor'; target_key := (payload->>'key')::uuid;
  IF kind='create' THEN
    IF operation='cancel' THEN
      INSERT INTO public.platform_company_request (actor_user_id,idempotency_key,payload_hash,cancelled_at)
        VALUES (actor,target_key,repeat('0',64),clock_timestamp()) ON CONFLICT (actor_user_id,idempotency_key) DO NOTHING;
      SELECT r.tenant_id,r.company_id,r.cancelled_at INTO found_tenant,found_company,cancelled
        FROM public.platform_company_request r WHERE r.actor_user_id=actor AND r.idempotency_key=target_key FOR UPDATE;
      exists_record := FOUND;
      IF exists_record AND found_tenant IS NULL AND found_company IS NULL AND cancelled IS NULL THEN
        UPDATE public.platform_company_request r SET cancelled_at=clock_timestamp() WHERE r.actor_user_id=actor AND r.idempotency_key=target_key;
        cancelled := clock_timestamp();
      END IF;
    ELSE
      SELECT r.tenant_id,r.company_id,r.cancelled_at INTO found_tenant,found_company,cancelled
        FROM public.platform_company_request r WHERE r.actor_user_id=actor AND r.idempotency_key=target_key;
      exists_record := FOUND;
    END IF;
  ELSE
    IF operation='cancel' THEN
      INSERT INTO public.platform_company_update_request (actor_user_id,idempotency_key,payload_hash,cancelled_at)
        VALUES (actor,target_key,repeat('0',64),clock_timestamp()) ON CONFLICT (actor_user_id,idempotency_key) DO NOTHING;
      SELECT r.tenant_id,r.company_id,r.result_version,r.cancelled_at INTO found_tenant,found_company,found_version,cancelled
        FROM public.platform_company_update_request r WHERE r.actor_user_id=actor AND r.idempotency_key=target_key FOR UPDATE;
      exists_record := FOUND;
      IF exists_record AND found_tenant IS NULL AND found_company IS NULL AND found_version IS NULL AND cancelled IS NULL THEN
        UPDATE public.platform_company_update_request r SET cancelled_at=clock_timestamp() WHERE r.actor_user_id=actor AND r.idempotency_key=target_key;
        cancelled := clock_timestamp();
      END IF;
    ELSE
      SELECT r.tenant_id,r.company_id,r.result_version,r.cancelled_at INTO found_tenant,found_company,found_version,cancelled
        FROM public.platform_company_update_request r WHERE r.actor_user_id=actor AND r.idempotency_key=target_key;
      exists_record := FOUND;
    END IF;
  END IF;
  IF NOT exists_record THEN RETURN jsonb_build_object('state','unknown'); END IF;
  IF found_tenant IS NOT NULL AND found_company IS NOT NULL AND (kind='create' OR found_version IS NOT NULL) THEN
    IF kind='create' THEN RETURN jsonb_build_object('state','completed','tenantId',found_tenant,'companyId',found_company); END IF;
    RETURN jsonb_build_object('state','completed','tenantId',found_tenant,'companyId',found_company,'version',found_version);
  END IF;
  IF cancelled IS NOT NULL THEN RETURN jsonb_build_object('state','cancelled'); END IF;
  RETURN jsonb_build_object('state','unknown');
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_attempt(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_attempt(text, text, text) TO planora_control;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_platform_permission(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text, p_permission text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE current_grant uuid; current_mfa uuid; current_roles text;
BEGIN
  IF session_user <> 'planora_control' OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles member
    WHERE pg_has_role(session_user, member.oid, 'MEMBER') AND (
      member.rolname <> session_user OR member.rolsuper OR member.rolbypassrls OR member.rolcreatedb OR member.rolcreaterole OR member.rolreplication
      OR member.rolname IN ('planora_runtime', 'planora_migration', 'pg_read_all_data', 'pg_write_all_data')
      OR EXISTS (SELECT 1 FROM pg_catalog.pg_namespace ns WHERE left(ns.nspname, 3) <> 'pg_' AND ns.nspname <> 'information_schema' AND has_schema_privilege(member.oid, ns.oid, 'CREATE'))
      OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE left(n.nspname, 3) <> 'pg_' AND n.nspname <> 'information_schema' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
          AND (has_table_privilege(member.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_any_column_privilege(member.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
      )
    )
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE left(n.nspname,3) <> 'pg_' AND n.nspname <> 'information_schema' AND c.relkind='S'
      AND has_sequence_privilege(session_user,c.oid,'USAGE,SELECT,UPDATE')
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE left(n.nspname,3) <> 'pg_' AND n.nspname <> 'information_schema' AND p.prosecdef
      AND has_function_privilege(session_user,p.oid,'EXECUTE')
      AND NOT (p.oid = ANY(array_remove(ARRAY[
        to_regprocedure('public.platform_company_create(text,text,text)')::oid,
        to_regprocedure('public.platform_company_details(text,text,text)')::oid,
        to_regprocedure('public.platform_company_update(text,text,text)')::oid,
        to_regprocedure('public.platform_company_attempt(text,text,text)')::oid,
        to_regprocedure('public.platform_company_page(text,text,uuid,uuid,text,text,text,uuid,uuid,integer)')::oid,
        to_regprocedure('public.platform_company_total(text,text,uuid,uuid,text)')::oid
      ], NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_catalog.pg_roles grantee ON grantee.oid=a.grantee
    WHERE grantee.rolname=session_user AND a.privilege_type='EXECUTE'
      AND NOT (p.oid = ANY(array_remove(ARRAY[
        to_regprocedure('public.platform_company_create(text,text,text)')::oid,
        to_regprocedure('public.platform_company_details(text,text,text)')::oid,
        to_regprocedure('public.platform_company_update(text,text,text)')::oid,
        to_regprocedure('public.platform_company_attempt(text,text,text)')::oid,
        to_regprocedure('public.platform_company_page(text,text,uuid,uuid,text,text,text,uuid,uuid,integer)')::oid,
        to_regprocedure('public.platform_company_total(text,text,uuid,uuid,text)')::oid
      ], NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='pg_catalog' AND p.proname = ANY(ARRAY[
      'pg_read_file','pg_read_binary_file','pg_ls_dir','pg_stat_file','pg_ls_logdir','pg_ls_waldir','pg_ls_tmpdir',
      'pg_ls_logicalmapdir','pg_ls_logicalsnapdir','pg_ls_replslotdir','lo_import','lo_export','pg_reload_conf','pg_rotate_logfile'
    ]) AND has_function_privilege(session_user,p.oid,'EXECUTE')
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
      WHERE ar.user_id = p_actor AND rp.permission_code = p_permission
  ) THEN RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501'; END IF;
END;
$$;
