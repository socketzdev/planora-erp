-- Catálogo comercial real, mas sem cobrar/autorizar acesso automaticamente.
CREATE TABLE public.platform_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (length(code) BETWEEN 2 AND 40 AND code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  price_cents bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  currency text NOT NULL DEFAULT 'BRL' CHECK (currency='BRL'),
  billing_period text NOT NULL CHECK (billing_period IN ('monthly','yearly')),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version BETWEEN 1 AND 1000000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE public.platform_plan_mutation (
  actor_user_id text NOT NULL,
  request_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(actor_user_id,request_key)
);
--> statement-breakpoint
CREATE TABLE public.platform_plan_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.platform_plan(id) ON DELETE RESTRICT,
  actor_user_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated')),
  previous_version integer,
  new_version integer NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX platform_plan_audit_recent ON public.platform_plan_audit(changed_at DESC,id DESC);
--> statement-breakpoint
ALTER TABLE public.platform_plan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_plan FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_plan_mutation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_plan_mutation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_plan_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_plan_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY platform_plan_maintenance ON public.platform_plan FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY platform_plan_mutation_maintenance ON public.platform_plan_mutation FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY platform_plan_audit_maintenance ON public.platform_plan_audit FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
REVOKE ALL ON public.platform_plan,public.platform_plan_mutation,public.platform_plan_audit
  FROM PUBLIC,planora_control,planora_runtime,planora_worker;
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason',true);
BEGIN
  PERFORM set_config('planora.audit_reason','Cadastro e gestão auditada de planos comerciais, sem cobrança.',true);
  INSERT INTO public.platform_permission (code,description) VALUES
    ('platform.commercial.read','Consultar catálogo comercial e planos'),
    ('platform.commercial.manage','Cadastrar e editar os planos comerciais');
  INSERT INTO public.platform_role_permission(role_id,permission_code) VALUES
    ('platform_admin','platform.commercial.read'),
    ('platform_admin','platform.commercial.manage'),
    ('commercial_admin','platform.commercial.read');
  PERFORM set_config('planora.audit_reason',COALESCE(previous_reason,''),true);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_plan_snapshot(
 p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.commercial.read');
  SELECT jsonb_build_object('serverTime',clock_timestamp(),
    'plans',COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id',p.id,'code',p.code,'name',p.name,'description',p.description,
      'priceCents',p.price_cents,'currency',p.currency,'billingPeriod',p.billing_period,
      'state',p.state,'version',p.version,'createdAt',p.created_at,'updatedAt',p.updated_at
    ) ORDER BY p.updated_at DESC,p.id DESC) FROM (SELECT * FROM public.platform_plan ORDER BY updated_at DESC,id DESC LIMIT 250) p),'[]'::jsonb),
    'summary',jsonb_build_object('total',(SELECT count(*) FROM public.platform_plan),
      'published',(SELECT count(*) FROM public.platform_plan WHERE state='published'),
      'draft',(SELECT count(*) FROM public.platform_plan WHERE state='draft'),
      'archived',(SELECT count(*) FROM public.platform_plan WHERE state='archived')),
    'events',COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e."changedAt" DESC,e.id DESC)
       FROM (SELECT a.id,a.plan_id AS "planId",p.name AS "planName",a.action,a.new_version AS "version",
         a.changed_at AS "changedAt" FROM public.platform_plan_audit a
         JOIN public.platform_plan p ON p.id=a.plan_id ORDER BY a.changed_at DESC,a.id DESC LIMIT 30) e),'[]'::jsonb)
    ) INTO result;
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_plan_snapshot(text,text,uuid,uuid,text) FROM PUBLIC,planora_runtime,planora_worker,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_plan_snapshot(text,text,uuid,uuid,text) TO planora_control;
--> statement-breakpoint
CREATE FUNCTION public.platform_plan_save(p_assertion text,p_signature text,p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; actor text; request_key uuid; payload_hash text;
  existing public.platform_plan_mutation%ROWTYPE;
  record public.platform_plan%ROWTYPE;
  target uuid; previous_version integer;
  result jsonb;
BEGIN
  assertion:=public.verify_platform_company_request(p_assertion,p_signature,p_payload,
    'commercial.plan.save','platform.commercial.manage');
  payload:=p_payload::jsonb;
  IF jsonb_typeof(payload)<>'object' OR
     (SELECT count(*) FROM jsonb_object_keys(payload))<>8 OR
     NOT(payload ?& array['id','code','name','description','priceCents','billingPeriod','state','expectedVersion']) OR
     (payload->>'id' IS NOT NULL AND COALESCE(payload->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') OR
     jsonb_typeof(payload->'expectedVersion')<>'number' OR COALESCE(payload->>'expectedVersion','') !~ '^(0|[1-9][0-9]{0,8})$' OR
     jsonb_typeof(payload->'priceCents')<>'number' OR COALESCE(payload->>'priceCents','') !~ '^(0|[1-9][0-9]{0,8})$' OR
     (payload->>'priceCents')::bigint>100000000 OR
     jsonb_typeof(payload->'code')<>'string' OR
     length(payload->>'code') NOT BETWEEN 2 AND 40 OR (payload->>'code') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR
     jsonb_typeof(payload->'name')<>'string' OR
     length(btrim(payload->>'name')) NOT BETWEEN 2 AND 80 OR (payload->>'name') ~ '[[:cntrl:]]' OR
     jsonb_typeof(payload->'description')<>'string' OR length(payload->>'description')>500 OR
     (payload->>'description') ~ '[[:cntrl:]]' OR
     payload->>'billingPeriod' NOT IN ('monthly','yearly') OR
     payload->>'state' NOT IN ('draft','published','archived') THEN
    RETURN jsonb_build_object('error','INVALID_PLAN');
  END IF;
  actor:=assertion->>'actor';request_key:=(assertion->>'key')::uuid;
  payload_hash:=encode(sha256(convert_to(p_payload,'UTF8')),'hex');
  INSERT INTO public.platform_plan_mutation(actor_user_id,request_key,payload_hash)
    VALUES(actor,request_key,payload_hash) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO existing FROM public.platform_plan_mutation
      WHERE actor_user_id=actor AND request_key=request_key FOR UPDATE;
    IF NOT FOUND OR existing.payload_hash<>payload_hash THEN
      RETURN jsonb_build_object('error','IDEMPOTENCY_CONFLICT');
    END IF;
    RETURN CASE WHEN existing.result IS NOT NULL THEN jsonb_set(existing.result,'{replayed}','true'::jsonb) ELSE jsonb_build_object('error','UNAVAILABLE') END;
  END IF;
  IF payload->>'id' IS NULL THEN
    IF (payload->>'expectedVersion')::integer<>0 THEN
      result:=jsonb_build_object('error','VERSION_CONFLICT');
    ELSE
      INSERT INTO public.platform_plan(code,name,description,price_cents,billing_period,state)
        VALUES(payload->>'code',btrim(payload->>'name'),payload->>'description',
          (payload->>'priceCents')::bigint,payload->>'billingPeriod',payload->>'state')
        ON CONFLICT(code) DO NOTHING RETURNING * INTO record;
      IF NOT FOUND THEN
        result:=jsonb_build_object('error','PLAN_CONFLICT');
      ELSE
        INSERT INTO public.platform_plan_audit(plan_id,actor_user_id,action,new_version)
          VALUES(record.id,actor,'created',record.version);
      END IF;
    END IF;
  ELSE
    target:=(payload->>'id')::uuid;
    SELECT * INTO record FROM public.platform_plan WHERE id=target FOR UPDATE;
    IF NOT FOUND THEN
      result:=jsonb_build_object('error','NOT_FOUND');
    ELSIF record.version<>(payload->>'expectedVersion')::integer THEN
      result:=jsonb_build_object('error','VERSION_CONFLICT');
    ELSE
      previous_version:=record.version;
      UPDATE public.platform_plan SET code=payload->>'code',
        name=btrim(payload->>'name'),description=payload->>'description',
        price_cents=(payload->>'priceCents')::bigint,billing_period=payload->>'billingPeriod',
        state=payload->>'state',version=version+1,updated_at=clock_timestamp()
        WHERE id=target RETURNING * INTO record;
      INSERT INTO public.platform_plan_audit(plan_id,actor_user_id,action,previous_version,new_version)
        VALUES(record.id,actor,'updated',previous_version,record.version);
    END IF;
  END IF;
  IF result IS NULL THEN
    result:=jsonb_build_object('plan',jsonb_build_object('id',record.id,'code',record.code,
      'name',record.name,'description',record.description,'priceCents',record.price_cents,
      'currency',record.currency,'billingPeriod',record.billing_period,'state',record.state,
      'version',record.version,'createdAt',record.created_at,'updatedAt',record.updated_at),
      'replayed',false);
  END IF;
  UPDATE public.platform_plan_mutation SET result=result
    WHERE actor_user_id=actor AND request_key=request_key;
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_plan_save(text,text,text) FROM PUBLIC,planora_runtime,planora_worker,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_plan_save(text,text,text) TO planora_control;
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
        to_regprocedure('public.platform_plan_save(text,text,text)')::oid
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
        to_regprocedure('public.platform_plan_save(text,text,text)')::oid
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
