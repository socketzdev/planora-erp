ALTER TABLE public.platform_company_write_audit DROP CONSTRAINT platform_company_write_audit_event_check;
--> statement-breakpoint
ALTER TABLE public.platform_company_write_audit ADD CONSTRAINT platform_company_write_audit_event_check CHECK (event IN ('company_created', 'company_updated'));
--> statement-breakpoint
CREATE TABLE public.platform_company_update_request (
  actor_user_id text NOT NULL,
  idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  tenant_id uuid,
  company_id uuid,
  result_version integer,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_user_id, idempotency_key),
  CHECK ((tenant_id IS NULL AND company_id IS NULL AND result_version IS NULL) OR (tenant_id IS NOT NULL AND company_id IS NOT NULL AND result_version IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE public.platform_company_detail_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id text NOT NULL,
  session_id text NOT NULL,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.platform_company_update_request, public.platform_company_detail_audit FROM PUBLIC, planora_runtime, planora_control;
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de edição de empresas.', true);
  INSERT INTO public.platform_permission (code, description) VALUES ('platform.companies.edit', 'Editar dados cadastrais de empresas');
  INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ('platform_admin', 'platform.companies.edit');
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.verify_platform_company_request(p_assertion text, p_signature text, p_payload text, p_action text, p_permission text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; signing_key bytea; expected bytea; received bytea; difference integer := 0; i integer;
  actor text; session_id text; key_id uuid; nonce_id uuid; request_id uuid; grant_id uuid; mfa_id uuid; issued_at bigint; payload_hash text;
BEGIN
  IF p_assertion IS NULL OR length(p_assertion) > 8192 OR p_payload IS NULL OR length(p_payload) > 16384 OR
     p_signature IS NULL OR p_signature !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501';
  END IF;
  BEGIN assertion := p_assertion::jsonb; payload := p_payload::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END;
  IF jsonb_typeof(assertion) <> 'object' OR jsonb_typeof(payload) <> 'object' OR
     assertion->>'version' IS DISTINCT FROM '1' OR assertion->>'action' IS DISTINCT FROM p_action OR
     COALESCE(assertion->>'actor', '') = '' OR length(assertion->>'actor') > 128 OR
     COALESCE(assertion->>'session', '') = '' OR length(assertion->>'session') > 128 OR
     COALESCE(assertion->>'roles', '') = '' OR length(assertion->>'roles') > 4096 OR
     COALESCE(assertion->>'keyId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(assertion->>'nonce', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(assertion->>'key', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(assertion->>'grant', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(assertion->>'mfa', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(assertion->>'issuedAt', '') !~ '^[0-9]{13}$' OR
     COALESCE(assertion->>'payloadHash', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501';
  END IF;
  key_id := (assertion->>'keyId')::uuid;
  SELECT k.secret INTO signing_key FROM public.platform_write_key k WHERE k.id = key_id AND k.enabled FOR SHARE NOWAIT;
  IF NOT FOUND THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
  expected := public.hmac(convert_to(p_assertion, 'UTF8'), signing_key, 'sha256'); received := decode(p_signature, 'hex');
  FOR i IN 0..31 LOOP difference := difference | (get_byte(expected, i) # get_byte(received, i)); END LOOP;
  IF difference <> 0 THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
  issued_at := (assertion->>'issuedAt')::bigint;
  IF abs(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - issued_at) > 60000 THEN
    RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501';
  END IF;
  payload_hash := encode(sha256(convert_to(p_payload, 'UTF8')), 'hex');
  IF payload_hash IS DISTINCT FROM assertion->>'payloadHash' THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
  actor := assertion->>'actor'; session_id := assertion->>'session'; grant_id := (assertion->>'grant')::uuid;
  mfa_id := (assertion->>'mfa')::uuid; nonce_id := (assertion->>'nonce')::uuid; request_id := (assertion->>'key')::uuid;
  PERFORM public.check_platform_permission(actor, session_id, grant_id, mfa_id, assertion->>'roles', p_permission);
  DELETE FROM public.platform_write_nonce n WHERE n.created_at < clock_timestamp() - interval '5 minutes';
  INSERT INTO public.platform_write_nonce (key_id, nonce) VALUES (key_id, nonce_id) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
  RETURN assertion;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.verify_platform_company_request(text, text, text, text, text) FROM PUBLIC, planora_runtime, planora_control;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_details(p_assertion text, p_signature text, p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE assertion jsonb; payload jsonb; target_tenant uuid; target_company uuid; result jsonb;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'company.details', 'platform.companies.read');
  payload := p_payload::jsonb;
  IF COALESCE(payload->>'tenantId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(payload->>'companyId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid company reference' USING ERRCODE='22023';
  END IF;
  target_tenant := (payload->>'tenantId')::uuid; target_company := (payload->>'companyId')::uuid;
  SELECT jsonb_build_object('id',c.id,'tenantId',c.tenant_id,'name',c.name,'tenantStatus',t.status,'createdAt',c.created_at,
    'profileAvailable',p.company_id IS NOT NULL,'version',COALESCE(p.version,0),'legalName',p.legal_name,'document',p.document,
    'email',p.email,'phone',p.phone,'whatsapp',p.whatsapp,'website',p.website,'stateRegistration',p.state_registration,
    'municipalRegistration',p.municipal_registration,'address',p.address,'city',p.city,'state',p.state,'postalCode',p.postal_code,
    'country',p.country,'timezone',p.timezone,'currency',p.currency,'locale',p.locale,'ecosystemId',p.ecosystem_id,'segmentName',p.segment_name)
    INTO result FROM public.company c JOIN public.tenant t ON t.id=c.tenant_id
    LEFT JOIN public.company_profile p ON p.tenant_id=c.tenant_id AND p.company_id=c.id
    WHERE c.tenant_id=target_tenant AND c.id=target_company;
  IF result IS NOT NULL THEN
    INSERT INTO public.platform_company_detail_audit (actor_user_id,session_id,tenant_id,company_id)
      VALUES (assertion->>'actor',assertion->>'session',target_tenant,target_company);
  END IF;
  RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_details(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_details(text, text, text) TO planora_control;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_update(p_assertion text, p_signature text, p_payload text)
RETURNS TABLE(tenant_id uuid, company_id uuid, version integer, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE assertion jsonb; payload jsonb; data jsonb; actor text; request_id uuid; payload_hash text; claimed boolean;
  target_tenant uuid; target_company uuid; existing_tenant uuid; existing_company uuid; original_hash text;
  expected_version integer; actual_version integer; new_version integer; previous_result integer; inserted integer;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'company.update', 'platform.companies.edit');
  payload := p_payload::jsonb; data := payload->'data';
  IF COALESCE(payload->>'tenantId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(payload->>'companyId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(payload->>'version', '') !~ '^(0|[1-9][0-9]{0,8})$' OR jsonb_typeof(data) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid company update' USING ERRCODE='22023';
  END IF;
  actor := assertion->>'actor'; request_id := (assertion->>'key')::uuid; payload_hash := assertion->>'payloadHash';
  target_tenant := (payload->>'tenantId')::uuid; target_company := (payload->>'companyId')::uuid; expected_version := (payload->>'version')::integer;
  INSERT INTO public.platform_company_update_request AS r (actor_user_id,idempotency_key,payload_hash)
    VALUES (actor,request_id,payload_hash) ON CONFLICT (actor_user_id,idempotency_key) DO NOTHING RETURNING true INTO claimed;
  IF NOT COALESCE(claimed,false) THEN
    SELECT r.payload_hash,r.tenant_id,r.company_id,r.result_version INTO original_hash,existing_tenant,existing_company,previous_result
      FROM public.platform_company_update_request r WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
    IF original_hash IS DISTINCT FROM payload_hash OR existing_tenant IS NULL OR existing_company IS NULL OR previous_result IS NULL THEN
      RAISE EXCEPTION 'idempotency conflict' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT existing_tenant,existing_company,previous_result,true; RETURN;
  END IF;
  PERFORM 1 FROM public.company c WHERE c.tenant_id=target_tenant AND c.id=target_company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company not found' USING ERRCODE='P0002'; END IF;
  SELECT p.version INTO actual_version FROM public.company_profile p WHERE p.tenant_id=target_tenant AND p.company_id=target_company FOR UPDATE;
  actual_version := COALESCE(actual_version,0);
  IF actual_version <> expected_version THEN RAISE EXCEPTION 'company version conflict' USING ERRCODE='40001'; END IF;
  IF actual_version=0 THEN
    INSERT INTO public.company_profile (tenant_id,company_id,legal_name,document,email,phone,whatsapp,website,state_registration,municipal_registration,address,city,state,postal_code,country,timezone,currency,locale,ecosystem_id,segment_name)
      VALUES (target_tenant,target_company,data->>'legalName',data->>'document',data->>'email',data->>'phone',data->>'whatsapp',data->>'website',data->>'stateRegistration',data->>'municipalRegistration',data->>'address',data->>'city',data->>'state',data->>'postalCode',data->>'country',data->>'timezone',data->>'currency',data->>'locale',data->>'ecosystemId',data->>'segmentName')
      ON CONFLICT (document) DO NOTHING RETURNING 1 INTO inserted;
    IF inserted IS NULL THEN RAISE EXCEPTION 'company registration conflict' USING ERRCODE='23505'; END IF;
    new_version := 1;
  ELSE
    BEGIN
      UPDATE public.company_profile p SET legal_name=data->>'legalName',document=data->>'document',email=data->>'email',phone=data->>'phone',whatsapp=data->>'whatsapp',website=data->>'website',
        state_registration=data->>'stateRegistration',municipal_registration=data->>'municipalRegistration',address=data->>'address',city=data->>'city',state=data->>'state',postal_code=data->>'postalCode',
        country=data->>'country',timezone=data->>'timezone',currency=data->>'currency',locale=data->>'locale',ecosystem_id=data->>'ecosystemId',segment_name=data->>'segmentName',
        version=p.version+1,updated_at=clock_timestamp() WHERE p.tenant_id=target_tenant AND p.company_id=target_company RETURNING p.version INTO new_version;
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'company registration conflict' USING ERRCODE='23505'; END;
  END IF;
  UPDATE public.company c SET name=data->>'name' WHERE c.tenant_id=target_tenant AND c.id=target_company;
  UPDATE public.platform_company_update_request r SET tenant_id=target_tenant,company_id=target_company,result_version=new_version
    WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
  INSERT INTO public.platform_company_write_audit (event,actor_user_id,session_id,tenant_id,company_id)
    VALUES ('company_updated',actor,assertion->>'session',target_tenant,target_company);
  RETURN QUERY SELECT target_tenant,target_company,new_version,false;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_update(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_update(text, text, text) TO planora_control;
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
