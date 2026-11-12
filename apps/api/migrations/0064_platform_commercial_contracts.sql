-- Contratos comerciais administrativos. Não cobram pagamentos nem concedem licenças.
-- Preço e ciclo fixados no instante da atribuição, mesmo após edição do catálogo.
CREATE TABLE public.platform_company_contract (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  plan_id uuid NOT NULL REFERENCES public.platform_plan(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK(status IN ('proposed','trial','manual','cancelled')),
  trial_ends_at timestamptz,
  plan_name text NOT NULL, price_cents bigint NOT NULL CHECK(price_cents BETWEEN 0 AND 100000000),
  currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
  billing_period text NOT NULL CHECK(billing_period IN ('monthly','yearly')),
  version integer NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 1000000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id),
  FOREIGN KEY(tenant_id,company_id) REFERENCES public.company(tenant_id,id) ON DELETE CASCADE,
  CONSTRAINT platform_contract_trial_pair CHECK((status='trial')=(trial_ends_at IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX platform_contract_plan_state_idx ON public.platform_company_contract(plan_id,status);
--> statement-breakpoint
CREATE TABLE public.platform_contract_mutation (
  actor_user_id text NOT NULL,
  request_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK(payload_hash~'^[0-9a-f]{64}$'),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(actor_user_id,request_key)
);
--> statement-breakpoint
CREATE TABLE public.platform_contract_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  actor_user_id text NOT NULL,
  action text NOT NULL CHECK(action IN ('assigned','updated')),
  from_status text, to_status text NOT NULL,
  plan_id uuid NOT NULL,
  version integer NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX platform_contract_audit_recent_idx ON public.platform_contract_audit(changed_at DESC,id DESC);
--> statement-breakpoint
ALTER TABLE public.platform_company_contract ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_company_contract FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_contract_mutation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_contract_mutation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_contract_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_contract_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY commercial_contract_maintenance ON public.platform_company_contract FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY commercial_contract_mutation_maintenance ON public.platform_contract_mutation FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY commercial_contract_audit_maintenance ON public.platform_contract_audit FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
REVOKE ALL ON public.platform_company_contract,public.platform_contract_mutation,public.platform_contract_audit
  FROM PUBLIC,planora_control,planora_runtime,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_contract_snapshot(
  p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text,p_limit integer DEFAULT 100
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  result jsonb;
  summary jsonb;
  contracts jsonb;
  history jsonb;
BEGIN
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.commercial.read');
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'invalid contract limit' USING ERRCODE='22023';
  END IF;
  SELECT jsonb_build_object(
    'total',count(*),'proposed',count(*) FILTER(WHERE status='proposed'),
    'trial',count(*) FILTER(WHERE status='trial' AND trial_ends_at>clock_timestamp()),
    'expired',count(*) FILTER(WHERE status='trial' AND trial_ends_at<=clock_timestamp()),
    'manual',count(*) FILTER(WHERE status='manual'),
    'cancelled',count(*) FILTER(WHERE status='cancelled')
  ) INTO summary FROM public.platform_company_contract;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x."updatedAt" DESC,x."tenantId",x."companyId"),'[]'::jsonb)
    INTO contracts FROM (
    SELECT c.tenant_id AS "tenantId",c.company_id AS "companyId",company.name AS "companyName",
      c.plan_id AS "planId",c.plan_name AS "planName",
      c.price_cents AS "priceCents",c.currency,c.billing_period AS "billingPeriod",
      c.status,CASE WHEN c.status='trial' AND c.trial_ends_at<=clock_timestamp() THEN 'expired' ELSE c.status END AS "effectiveStatus",
      c.trial_ends_at AS "trialEndsAt",c.version,c.updated_at AS "updatedAt",c.created_at AS "createdAt"
    FROM public.platform_company_contract c
    JOIN public.company company ON company.tenant_id=c.tenant_id AND company.id=c.company_id
    ORDER BY c.updated_at DESC,c.tenant_id,c.company_id LIMIT p_limit
  ) x;
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x."changedAt" DESC,x.id DESC),'[]'::jsonb)
    INTO history FROM (
      SELECT a.id,a.tenant_id AS "tenantId",a.company_id AS "companyId",company.name AS "companyName",
        a.action,a.from_status AS "fromStatus",a.to_status AS "toStatus",
        a.plan_id AS "planId",a.version,a.changed_at AS "changedAt"
      FROM public.platform_contract_audit a JOIN public.company company
        ON company.tenant_id=a.tenant_id AND company.id=a.company_id
      ORDER BY a.changed_at DESC,a.id DESC LIMIT 30
    ) x;
  result:=jsonb_build_object('serverTime',clock_timestamp(),'summary',summary,'contracts',contracts,'events',history);
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_contract_snapshot(text,text,uuid,uuid,text,integer)
  FROM PUBLIC,planora_runtime,planora_worker,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_contract_snapshot(text,text,uuid,uuid,text,integer) TO planora_control;
--> statement-breakpoint
CREATE FUNCTION public.platform_contract_assign(p_assertion text,p_signature text,p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; actor text; idempotency_key uuid; payload_hash text;
  stored public.platform_contract_mutation%ROWTYPE;
  existing public.platform_company_contract%ROWTYPE;
  assigned public.platform_company_contract%ROWTYPE;
  plan_rec public.platform_plan%ROWTYPE;
  target_tenant uuid; target_company uuid; target_plan uuid;
  new_status text; days integer; expected_version integer;
  v_result jsonb;
BEGIN
  assertion:=public.verify_platform_company_request(p_assertion,p_signature,p_payload,
    'commercial.contract.assign','platform.commercial.manage');
  payload:=p_payload::jsonb;
  IF jsonb_typeof(payload)<>'object' OR
    (SELECT count(*) FROM jsonb_object_keys(payload))<>6 OR
    NOT(payload ?& array['tenantId','companyId','planId','status','trialDays','expectedVersion']) OR
    COALESCE(payload->>'tenantId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    COALESCE(payload->>'companyId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    COALESCE(payload->>'planId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
    payload->>'status' NOT IN ('proposed','trial','manual','cancelled') OR
    jsonb_typeof(payload->'expectedVersion')<>'number' OR
      COALESCE(payload->>'expectedVersion','') !~ '^(0|[1-9][0-9]{0,8})$' OR
    (payload->>'status'='trial' AND (jsonb_typeof(payload->'trialDays')<>'number' OR
      COALESCE(payload->>'trialDays','') !~ '^[1-9][0-9]?$' OR
      (payload->>'trialDays')::integer>90)) OR
    (payload->>'status'<>'trial' AND jsonb_typeof(payload->'trialDays')<>'null') THEN
    RETURN jsonb_build_object('error','INVALID_CONTRACT');
  END IF;
  actor:=assertion->>'actor';idempotency_key:=(assertion->>'key')::uuid;
  payload_hash:=encode(sha256(convert_to(p_payload,'UTF8')),'hex');
  INSERT INTO public.platform_contract_mutation(actor_user_id,request_key,payload_hash)
    VALUES(actor,idempotency_key,payload_hash) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO stored FROM public.platform_contract_mutation
      WHERE actor_user_id=actor AND request_key=idempotency_key FOR UPDATE;
    IF NOT FOUND OR stored.payload_hash<>payload_hash THEN
      RETURN jsonb_build_object('error','IDEMPOTENCY_CONFLICT');
    END IF;
    RETURN CASE WHEN stored.result IS NOT NULL THEN
      jsonb_set(stored.result,'{replayed}','true'::jsonb) ELSE jsonb_build_object('error','UNAVAILABLE') END;
  END IF;
  target_tenant:=(payload->>'tenantId')::uuid;
  target_company:=(payload->>'companyId')::uuid;
  target_plan:=(payload->>'planId')::uuid;
  new_status:=payload->>'status';
  days:=CASE WHEN new_status='trial' THEN (payload->>'trialDays')::integer ELSE NULL END;
  expected_version:=(payload->>'expectedVersion')::integer;
  PERFORM 1 FROM public.company WHERE tenant_id=target_tenant AND id=target_company FOR SHARE;
  IF NOT FOUND THEN
    v_result:=jsonb_build_object('error','COMPANY_NOT_FOUND');
  ELSE
    SELECT * INTO existing FROM public.platform_company_contract
      WHERE tenant_id=target_tenant AND company_id=target_company FOR UPDATE;
    IF FOUND AND existing.version<>expected_version THEN
      v_result:=jsonb_build_object('error','VERSION_CONFLICT');
    ELSIF NOT FOUND AND (expected_version<>0 OR new_status='cancelled') THEN
      v_result:=jsonb_build_object('error','VERSION_CONFLICT');
    ELSE
      SELECT * INTO plan_rec FROM public.platform_plan WHERE id=target_plan FOR SHARE;
      IF NOT FOUND OR (new_status<>'cancelled' AND plan_rec.state<>'published') THEN
        v_result:=jsonb_build_object('error','PLAN_UNAVAILABLE');
      ELSIF new_status='cancelled' AND (existing.plan_id IS DISTINCT FROM target_plan) THEN
        v_result:=jsonb_build_object('error','VERSION_CONFLICT');
      ELSE
        IF existing.tenant_id IS NULL THEN
          INSERT INTO public.platform_company_contract(
            tenant_id,company_id,plan_id,status,trial_ends_at,plan_name,price_cents,currency,billing_period)
          VALUES(target_tenant,target_company,target_plan,new_status,
            CASE WHEN new_status='trial' THEN clock_timestamp()+days*interval '1 day' ELSE NULL END,
            plan_rec.name,plan_rec.price_cents,plan_rec.currency,plan_rec.billing_period)
          RETURNING * INTO assigned;
          INSERT INTO public.platform_contract_audit(tenant_id,company_id,actor_user_id,action,to_status,plan_id,version)
            VALUES(target_tenant,target_company,actor,'assigned',new_status,target_plan,assigned.version);
        ELSE
          UPDATE public.platform_company_contract SET plan_id=target_plan,status=new_status,
            trial_ends_at=CASE WHEN new_status='trial' THEN clock_timestamp()+days*interval '1 day' ELSE NULL END,
            plan_name=CASE WHEN new_status='cancelled' THEN existing.plan_name ELSE plan_rec.name END,
            price_cents=CASE WHEN new_status='cancelled' THEN existing.price_cents ELSE plan_rec.price_cents END,
            currency=CASE WHEN new_status='cancelled' THEN existing.currency ELSE plan_rec.currency END,
            billing_period=CASE WHEN new_status='cancelled' THEN existing.billing_period ELSE plan_rec.billing_period END,
            version=version+1,updated_at=clock_timestamp()
          WHERE tenant_id=target_tenant AND company_id=target_company RETURNING * INTO assigned;
          INSERT INTO public.platform_contract_audit(tenant_id,company_id,actor_user_id,action,
            from_status,to_status,plan_id,version)
          VALUES(target_tenant,target_company,actor,'updated',existing.status,new_status,target_plan,assigned.version);
        END IF;
      END IF;
    END IF;
  END IF;
  IF v_result IS NULL THEN
    v_result:=jsonb_build_object('contract',jsonb_build_object('tenantId',assigned.tenant_id,
      'companyId',assigned.company_id,'planId',assigned.plan_id,'planName',assigned.plan_name,
      'priceCents',assigned.price_cents,'currency',assigned.currency,'billingPeriod',assigned.billing_period,
      'status',assigned.status,'effectiveStatus',assigned.status,'trialEndsAt',assigned.trial_ends_at,
      'version',assigned.version,'createdAt',assigned.created_at,'updatedAt',assigned.updated_at),'replayed',false);
  END IF;
  UPDATE public.platform_contract_mutation SET result=v_result
    WHERE actor_user_id=actor AND request_key=idempotency_key;
  RETURN v_result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_contract_assign(text,text,text)
  FROM PUBLIC,planora_runtime,planora_worker,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_contract_assign(text,text,text) TO planora_control;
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
        to_regprocedure('public.platform_contract_assign(text,text,text)')::oid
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
        to_regprocedure('public.platform_contract_assign(text,text,text)')::oid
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
