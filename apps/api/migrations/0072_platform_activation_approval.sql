-- Execução transacional e idempotente após preflight de ativação e confirmação humana.
ALTER TABLE public.platform_activation_check_audit
  ADD COLUMN ready boolean NOT NULL DEFAULT false,
  ADD COLUMN consumed_at timestamptz;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_activation_readiness(
  p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text,
  p_tenant uuid,p_company uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_status text;
  v_profile boolean;
  v_job_state text;
  v_validated boolean;
  v_owner boolean;
  v_contract boolean;
  v_contract_status text;
  v_token uuid;
  v_reasons text[] := ARRAY[]::text[];
BEGIN
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.companies.details.read');
  SELECT t.status INTO v_status
    FROM public.company c JOIN public.tenant t ON t.id=c.tenant_id
    WHERE c.tenant_id=p_tenant AND c.id=p_company FOR SHARE OF t,c NOWAIT;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.company_profile cp
    WHERE cp.tenant_id=p_tenant AND cp.company_id=p_company
      AND cp.email<>'' AND cp.ecosystem_id<>'' AND cp.segment_name<>''
  ) INTO v_profile;

  SELECT j.state INTO v_job_state
    FROM public.platform_provision_job j
    WHERE j.tenant_id=p_tenant AND j.company_id=p_company FOR SHARE NOWAIT;
  SELECT EXISTS(
    SELECT 1 FROM public.platform_provision_step s
    JOIN public.platform_provision_job j ON j.id=s.job_id
    WHERE j.tenant_id=p_tenant AND j.company_id=p_company
      AND s.step='validate' AND s.state='completed'
  ) INTO v_validated;

  SELECT EXISTS(
    SELECT 1 FROM public.platform_owner_link l
    JOIN public.tenant_membership m ON m.tenant_id=l.tenant_id AND m.user_id=l.user_id AND m.status='active'
    JOIN public.membership_company_scope cs ON cs.tenant_id=l.tenant_id AND cs.user_id=l.user_id
      AND cs.company_id=l.company_id
    WHERE l.tenant_id=p_tenant AND l.company_id=p_company AND l.status='accepted'
  ) INTO v_owner;

  SELECT cc.status INTO v_contract_status
    FROM public.platform_company_contract cc
    JOIN public.platform_plan pl ON pl.id=cc.plan_id AND pl.state='published'
    WHERE cc.tenant_id=p_tenant AND cc.company_id=p_company;
  v_contract := v_contract_status='manual' OR (
    v_contract_status='trial' AND EXISTS(
      SELECT 1 FROM public.platform_company_contract cc
      WHERE cc.tenant_id=p_tenant AND cc.company_id=p_company
        AND cc.trial_ends_at>clock_timestamp()
    )
  );

  IF v_status<>'pending' THEN
    v_reasons:=array_append(v_reasons,'TENANT_NOT_PENDING');
  END IF;
  IF NOT v_profile THEN
    v_reasons:=array_append(v_reasons,'PROFILE_INCOMPLETE');
  END IF;
  IF v_job_state IS NULL OR v_job_state NOT IN ('blocked','queued') THEN
    v_reasons:=array_append(v_reasons,'PROVISION_JOB_NOT_READY');
  END IF;
  IF NOT v_validated THEN
    v_reasons:=array_append(v_reasons,'VALIDATION_NOT_COMPLETED');
  END IF;
  IF NOT v_owner THEN
    v_reasons:=array_append(v_reasons,'OWNER_NOT_ACCEPTED');
  END IF;
  IF NOT COALESCE(v_contract,false) THEN
    v_reasons:=array_append(v_reasons,'ELIGIBLE_CONTRACT_REQUIRED');
  END IF;

  INSERT INTO public.platform_activation_check_audit(actor_user_id,session_id,tenant_id,company_id,ready)
    VALUES(p_actor,p_session,p_tenant,p_company,cardinality(v_reasons)=0)
    RETURNING id INTO v_token;

  RETURN jsonb_build_object(
    'readyForManualApproval',cardinality(v_reasons)=0,
    'requiresExplicitApproval',true,'tenantStatus',v_status,
    'checks',jsonb_build_object('profile',v_profile,'workerValidated',v_validated,
      'ownerAccepted',v_owner,'eligibleContract',COALESCE(v_contract,false),
      'jobAwaitingApproval',COALESCE(v_job_state IN ('blocked','queued'),false)),
    'blockers',to_jsonb(v_reasons),
    'commercialState',COALESCE(v_contract_status,'none'),
    'financialProof','not_verified',
    'approvalToken',v_token,'readOnly',true,'checkedAt',clock_timestamp()
  );
END;
$$;
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason','Nova permissão exclusiva de ativação administrativa.',true);
  INSERT INTO public.platform_permission(code,description)
    VALUES('platform.companies.activate','Aprovar manualmente a ativação de uma empresa após MFA e pré-requisitos');
  INSERT INTO public.platform_role_permission(role_id,permission_code)
    VALUES('platform_admin','platform.companies.activate');
  PERFORM set_config('planora.audit_reason',COALESCE(previous_reason,''),true);
END;
$$;
--> statement-breakpoint
CREATE TABLE public.platform_activation_mutation(
  actor_user_id text NOT NULL,
  request_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK(payload_hash~'^[0-9a-f]{64}$'),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(actor_user_id,request_key)
);
--> statement-breakpoint
CREATE TABLE public.platform_activation_decision_audit(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  session_id text NOT NULL,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  approval_token uuid NOT NULL UNIQUE REFERENCES public.platform_activation_check_audit(id),
  request_key uuid NOT NULL,
  from_status text NOT NULL CHECK(from_status='pending'),
  to_status text NOT NULL CHECK(to_status='active'),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX platform_activation_decision_recent_idx
  ON public.platform_activation_decision_audit(occurred_at DESC);
--> statement-breakpoint
ALTER TABLE public.platform_activation_mutation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_activation_mutation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_activation_decision_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_activation_decision_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY platform_activation_mutation_maintenance ON public.platform_activation_mutation
  FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY platform_activation_decision_maintenance ON public.platform_activation_decision_audit
  FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
REVOKE ALL ON public.platform_activation_mutation,public.platform_activation_decision_audit
  FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_activate(
  p_assertion text,p_signature text,p_payload text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  a jsonb; p jsonb; actor text; v_session_id text; request_id uuid;
  target_tenant uuid; target_company uuid; token uuid;
  hash text; stored public.platform_activation_mutation%ROWTYPE;
  audit_ready boolean; audit_time timestamptz;
  status text; v_job_id uuid; job_state text; owner_id uuid; contract_id uuid;
  step record; step_count integer:=0; valid_step boolean:=false; v_result jsonb; ready jsonb;
BEGIN
  a:=public.verify_platform_company_request(p_assertion,p_signature,p_payload,
    'company.activate','platform.companies.activate');
  p:=p_payload::jsonb;
  IF jsonb_typeof(p)<>'object' OR
    (SELECT count(*) FROM jsonb_object_keys(p))<>4 OR
    NOT(p ?& ARRAY['tenantId','companyId','approvalToken','confirmation']) OR
    COALESCE(p->>'tenantId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    COALESCE(p->>'companyId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    COALESCE(p->>'approvalToken','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    p->>'confirmation' IS DISTINCT FROM 'ATIVAR EMPRESA' THEN
    RETURN jsonb_build_object('error','INVALID_CONFIRMATION');
  END IF;
  actor:=a->>'actor'; v_session_id:=a->>'session'; request_id:=(a->>'key')::uuid;
  target_tenant:=(p->>'tenantId')::uuid; target_company:=(p->>'companyId')::uuid;
  token:=(p->>'approvalToken')::uuid; hash:=a->>'payloadHash';

  INSERT INTO public.platform_activation_mutation(actor_user_id,request_key,payload_hash)
    VALUES(actor,request_id,hash) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO stored FROM public.platform_activation_mutation
      WHERE actor_user_id=actor AND request_key=request_id FOR UPDATE NOWAIT;
    IF NOT FOUND OR stored.payload_hash IS DISTINCT FROM hash OR stored.result IS NULL THEN
      RETURN jsonb_build_object('error','IDEMPOTENCY_CONFLICT');
    END IF;
    RETURN stored.result || jsonb_build_object('replayed',true);
  END IF;

  SELECT ac.ready,ac.checked_at INTO audit_ready,audit_time
    FROM public.platform_activation_check_audit ac
    WHERE ac.id=token AND ac.actor_user_id=actor AND ac.session_id=v_session_id
      AND ac.tenant_id=target_tenant AND ac.company_id=target_company AND ac.consumed_at IS NULL
    FOR UPDATE NOWAIT;
  IF NOT FOUND OR NOT audit_ready OR audit_time < clock_timestamp()-interval '5 minutes' THEN
    RETURN jsonb_build_object('error','PREFLIGHT_REQUIRED');
  END IF;

  SELECT t.status INTO status FROM public.tenant t WHERE t.id=target_tenant FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','NOT_FOUND'); END IF;
  IF status<>'pending' THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  PERFORM 1 FROM public.company c
    WHERE c.tenant_id=target_tenant AND c.id=target_company FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','NOT_FOUND'); END IF;
  PERFORM 1 FROM public.company_profile cp
    WHERE cp.tenant_id=target_tenant AND cp.company_id=target_company FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  SELECT j.id,j.state INTO v_job_id,job_state FROM public.platform_provision_job j
    WHERE j.tenant_id=target_tenant AND j.company_id=target_company FOR UPDATE NOWAIT;
  IF NOT FOUND OR job_state NOT IN ('blocked','queued') THEN
    RETURN jsonb_build_object('error','STATE_CONFLICT');
  END IF;
  FOR step IN SELECT s.step,s.state FROM public.platform_provision_step s
    WHERE s.job_id=v_job_id ORDER BY position FOR UPDATE NOWAIT
  LOOP
    step_count:=step_count+1;
    IF step.step='validate' AND step.state='completed' THEN valid_step:=true; END IF;
    IF step.state='failed' THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  END LOOP;
  IF step_count<>4 OR NOT valid_step THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  SELECT l.id INTO owner_id
    FROM public.platform_owner_link l
    JOIN public.tenant_membership m ON m.tenant_id=l.tenant_id AND m.user_id=l.user_id AND m.status='active'
    JOIN public.membership_company_scope cs ON cs.tenant_id=l.tenant_id AND cs.company_id=l.company_id AND cs.user_id=l.user_id
    WHERE l.tenant_id=target_tenant AND l.company_id=target_company AND l.status='accepted'
    FOR SHARE OF l,m,cs NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  SELECT cc.plan_id INTO contract_id
    FROM public.platform_company_contract cc
    JOIN public.platform_plan pl ON pl.id=cc.plan_id AND pl.state='published'
    WHERE cc.tenant_id=target_tenant AND cc.company_id=target_company
      AND (cc.status='manual' OR (cc.status='trial' AND cc.trial_ends_at>clock_timestamp()))
    FOR SHARE OF cc,pl NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;

  -- A verificação usa as MESMAS condições da prévia, sob os locks atuais.
  ready:=public.platform_activation_readiness(a->>'actor',v_session_id,(a->>'grant')::uuid,
    (a->>'mfa')::uuid,a->>'roles',target_tenant,target_company);
  IF ready->>'readyForManualApproval' IS DISTINCT FROM 'true' THEN
    RETURN jsonb_build_object('error','STATE_CONFLICT');
  END IF;

  UPDATE public.tenant t SET status='active' WHERE t.id=target_tenant AND t.status='pending';
  IF NOT FOUND THEN RETURN jsonb_build_object('error','STATE_CONFLICT'); END IF;
  UPDATE public.platform_provision_step SET state='completed',updated_at=clock_timestamp()
    WHERE job_id=v_job_id AND state='waiting';
  UPDATE public.platform_provision_job SET state='completed',blocked_reason=NULL,
    worker_id=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp()
    WHERE id=v_job_id;
  UPDATE public.platform_activation_check_audit SET consumed_at=clock_timestamp() WHERE id=token;
  INSERT INTO public.platform_activation_decision_audit(
    actor_user_id,session_id,tenant_id,company_id,approval_token,request_key,from_status,to_status
  ) VALUES(actor,v_session_id,target_tenant,target_company,token,request_id,'pending','active');
  v_result:=jsonb_build_object('tenantId',target_tenant,'companyId',target_company,
    'status','active','replayed',false,'auditRecorded',true);
  UPDATE public.platform_activation_mutation SET result=v_result
    WHERE actor_user_id=actor AND request_key=request_id;
  RETURN v_result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_activate(text,text,text)
  FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_activate(text,text,text) TO planora_control;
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
        to_regprocedure('public.platform_operations_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_plan_snapshot(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_plan_save(text,text,text)')::oid,
        to_regprocedure('public.platform_contract_snapshot(text,text,uuid,uuid,text,integer)')::oid,
        to_regprocedure('public.platform_contract_assign(text,text,text)')::oid,
        to_regprocedure('public.platform_ai_admit(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_activation_readiness(text,text,uuid,uuid,text,uuid,uuid)')::oid,
        to_regprocedure('public.platform_company_activate(text,text,text)')::oid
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
        to_regprocedure('public.platform_ai_admit(text,text,uuid,uuid,text)')::oid,
        to_regprocedure('public.platform_activation_readiness(text,text,uuid,uuid,text,uuid,uuid)')::oid,
        to_regprocedure('public.platform_company_activate(text,text,text)')::oid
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
