-- Planora AI Superadmin: controle de custo sem armazenar textos ou segredos.
CREATE TABLE public.platform_ai_usage (
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 128),
  window_kind text NOT NULL CHECK (window_kind IN ('10m','day')),
  window_start timestamptz NOT NULL,
  calls integer NOT NULL CHECK (calls BETWEEN 1 AND 500),
  PRIMARY KEY(actor,window_kind,window_start)
);
--> statement-breakpoint
REVOKE ALL ON public.platform_ai_usage FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_ai_admit(
  p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  window_short timestamptz := to_timestamp(floor(extract(epoch FROM clock_timestamp())/600)*600);
  window_day timestamptz := date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_count integer;
  v_daily integer;
BEGIN
  IF session_user <> 'planora_control' THEN
    RAISE EXCEPTION 'AI control access denied' USING ERRCODE='42501';
  END IF;
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.companies.read');
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'Invalid actor' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES('__platform__','day',window_day,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<500
    RETURNING calls INTO v_count;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'AI platform limit' USING ERRCODE='P7001';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES(p_actor,'day',window_day,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<40
    RETURNING calls INTO v_daily;
  IF v_daily IS NULL THEN
    RAISE EXCEPTION 'AI user day limit' USING ERRCODE='P7001';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES(p_actor,'10m',window_short,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<8
    RETURNING calls INTO v_count;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'AI user burst limit' USING ERRCODE='P7001';
  END IF;
  RETURN 40-v_daily;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_ai_admit(text,text,uuid,uuid,text)
  FROM PUBLIC,planora_runtime,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_ai_admit(text,text,uuid,uuid,text)
  TO planora_control;

--> statement-breakpoint
-- Lista explícita de SECURITY DEFINER permitidas para planora_control.
-- Sem esta entrada, a proteção existente bloqueia TODAS as rotas administrativas.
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
        to_regprocedure('public.platform_owner_link_create(text,text,text)')::oid,
        to_regprocedure('public.platform_owner_link_revoke(text,text,text)')::oid,
        to_regprocedure('public.platform_company_page(text,text,uuid,uuid,text,text,text,uuid,uuid,integer)')::oid,
        to_regprocedure('public.platform_company_total(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_plan_snapshot(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_plan_save(text,text,text)')::oid,
        to_regprocedure('public.platform_contract_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_contract_assign(text,text,text)')::oid,
        to_regprocedure('public.platform_ai_admit(text,text,uuid,uuid,text)')::oid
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
        to_regprocedure('public.platform_owner_link_create(text,text,text)')::oid,
        to_regprocedure('public.platform_owner_link_revoke(text,text,text)')::oid,
        to_regprocedure('public.platform_company_page(text,text,uuid,uuid,text,text,text,uuid,uuid,integer)')::oid,
        to_regprocedure('public.platform_company_total(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_plan_snapshot(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_plan_save(text,text,text)')::oid,
        to_regprocedure('public.platform_contract_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_contract_assign(text,text,text)')::oid,
        to_regprocedure('public.platform_ai_admit(text,text,uuid,uuid,text)')::oid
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
