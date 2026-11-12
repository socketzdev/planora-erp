-- Superadmin / Centro de Operações. Todos os dados vêm do provisionamento real.
-- Nenhuma credencial de runtime recebe acesso direto às tabelas internas.
CREATE TABLE public.platform_operations_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  session_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.platform_operations_audit FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE INDEX platform_operations_audit_occurred_idx ON public.platform_operations_audit(occurred_at DESC);
--> statement-breakpoint
CREATE FUNCTION public.platform_operations_snapshot(
  p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text,p_limit integer DEFAULT 50
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  result jsonb;
  companies_total bigint;
  tenants_active bigint;
  tenants_pending bigint;
  jobs_total bigint;
  queued bigint;
  running bigint;
  retry_wait bigint;
  blocked bigint;
  failed bigint;
  completed bigint;
  listings jsonb;
  history jsonb;
BEGIN
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.companies.read');
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid operations limit' USING ERRCODE='22023';
  END IF;
  SELECT COUNT(*),COUNT(*) FILTER (WHERE t.status='active'),COUNT(*) FILTER (WHERE t.status='pending')
    INTO companies_total,tenants_active,tenants_pending
    FROM public.company c JOIN public.tenant t ON t.id=c.tenant_id;
  SELECT COUNT(*),COUNT(*) FILTER (WHERE state='queued'),COUNT(*) FILTER (WHERE state='running'),
    COUNT(*) FILTER (WHERE state='retry_wait'),COUNT(*) FILTER (WHERE state='blocked'),
    COUNT(*) FILTER (WHERE state='failed'),COUNT(*) FILTER (WHERE state='completed')
    INTO jobs_total,queued,running,retry_wait,blocked,failed,completed
    FROM public.platform_provision_job;
  SELECT COALESCE(jsonb_agg(to_jsonb(q) - 'priority' ORDER BY q.priority,q."updatedAt" DESC,q."companyName"),'[]'::jsonb)
    INTO listings
    FROM (
      SELECT j.tenant_id AS "tenantId",j.company_id AS "companyId",c.name AS "companyName",
        t.status AS "tenantStatus",j.state,j.blocked_reason AS "blockedReason",
        j.last_error_code AS "lastErrorCode",j.attempts,j.next_attempt_at AS "nextAttemptAt",
        j.updated_at AS "updatedAt",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('step',s.step,'state',s.state) ORDER BY s.position)
          FROM public.platform_provision_step s WHERE s.job_id=j.id),'[]'::jsonb) AS steps,
        CASE j.state WHEN 'failed' THEN 0 WHEN 'blocked' THEN 1 WHEN 'retry_wait' THEN 2
          WHEN 'running' THEN 3 WHEN 'queued' THEN 4 ELSE 5 END AS priority
      FROM public.platform_provision_job j
      JOIN public.company c ON c.tenant_id=j.tenant_id AND c.id=j.company_id
      JOIN public.tenant t ON t.id=j.tenant_id
      ORDER BY priority,j.updated_at DESC,c.name
      LIMIT p_limit
    ) q;
  SELECT COALESCE(jsonb_agg(to_jsonb(entry) ORDER BY entry."occurredAt" DESC,entry.id DESC),'[]'::jsonb)
    INTO history FROM (
      SELECT e.id,e.event,e.occurred_at AS "occurredAt",c.name AS "companyName",
        j.tenant_id AS "tenantId",j.company_id AS "companyId"
      FROM public.platform_provision_event e
      JOIN public.platform_provision_job j ON j.id=e.job_id
      JOIN public.company c ON c.tenant_id=j.tenant_id AND c.id=j.company_id
      ORDER BY e.occurred_at DESC,e.id DESC LIMIT 30
    ) entry;
  INSERT INTO public.platform_operations_audit(actor_user_id,session_id) VALUES(p_actor,p_session);
  result:=jsonb_build_object('serverTime',clock_timestamp(),'summary',jsonb_build_object(
    'companies',companies_total,'activeCompanies',tenants_active,'pendingCompanies',tenants_pending,
    'jobs',jobs_total,'queued',queued,'running',running,'retryWait',retry_wait,'blocked',blocked,
    'failed',failed,'completed',completed),'jobs',listings,'events',history);
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)
  FROM PUBLIC,planora_runtime,planora_worker,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)
  TO planora_control;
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
        to_regprocedure('public.platform_owner_link_create(text,text,text)')::oid,
        to_regprocedure('public.platform_owner_link_revoke(text,text,text)')::oid,
        to_regprocedure('public.platform_company_page(text,text,uuid,uuid,text,text,text,uuid,uuid,integer)')::oid,
        to_regprocedure('public.platform_company_total(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)')::oid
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
        to_regprocedure('public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)')::oid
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
