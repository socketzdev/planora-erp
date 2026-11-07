INSERT INTO public.platform_permission (code,description) VALUES ('platform.sessions.manage','Gerenciar as próprias sessões do console');
--> statement-breakpoint
INSERT INTO public.platform_role_permission (role_id,permission_code)
  SELECT id,'platform.sessions.manage' FROM public.platform_role WHERE NOT recovery_only;
--> statement-breakpoint
CREATE TABLE public.platform_session_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  executor_session_id text NOT NULL,
  target_session_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX platform_session_audit_actor_idx ON public.platform_session_audit (actor_user_id,occurred_at);
--> statement-breakpoint
REVOKE ALL ON public.platform_session_audit FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_session_revoke(p_assertion text,p_signature text,p_payload text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE assertion jsonb; payload jsonb; actor text; executor text; target text; proof_expiry bigint;
  locked record; executor_active boolean:=false; target_active boolean:=false;
BEGIN
  assertion:=public.verify_platform_company_request(p_assertion,p_signature,p_payload,'platform.session.revoke','platform.sessions.manage');
  payload:=p_payload::jsonb; actor:=assertion->>'actor'; executor:=assertion->>'session'; target:=payload->>'targetSessionId';
  IF COALESCE(target,'') !~ '^[A-Za-z0-9_-]{1,128}$' OR COALESCE(assertion->>'proofExpiresAt','') !~ '^[0-9]{13}$' THEN
    RAISE EXCEPTION 'session access denied' USING ERRCODE='42501';
  END IF;
  proof_expiry:=(assertion->>'proofExpiresAt')::bigint;
  FOR locked IN SELECT s.id,s."expiresAt">clock_timestamp() AS active FROM public.session s
    WHERE s."userId"=actor AND s.id=ANY(ARRAY[executor,target]) ORDER BY s.id FOR UPDATE NOWAIT
  LOOP
    IF locked.id=executor AND locked.active THEN executor_active:=true; END IF;
    IF locked.id=target AND locked.active THEN target_active:=true; END IF;
  END LOOP;
  IF proof_expiry<=floor(extract(epoch FROM clock_timestamp())*1000)::bigint OR NOT executor_active THEN
    RAISE EXCEPTION 'session access denied' USING ERRCODE='42501';
  END IF;
  IF NOT target_active THEN RETURN 'not_found'; END IF;
  DELETE FROM public.session WHERE id=target AND "userId"=actor;
  INSERT INTO public.platform_session_audit (actor_user_id,executor_session_id,target_session_id) VALUES (actor,executor,target);
  RETURN CASE WHEN target=executor THEN 'revoked_current' ELSE 'revoked_other' END;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_session_revoke(text,text,text) FROM PUBLIC,planora_runtime,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_session_revoke(text,text,text) TO planora_control;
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
        to_regprocedure('public.platform_provision_retry(text,text,text)')::oid,
        to_regprocedure('public.platform_session_revoke(text,text,text)')::oid,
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
        to_regprocedure('public.platform_provision_retry(text,text,text)')::oid,
        to_regprocedure('public.platform_session_revoke(text,text,text)')::oid,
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
