-- Expected business failures roll back only the inner operation, allowing the
-- verified nonce to commit in the caller's normal autocommit transaction.
DROP FUNCTION public.platform_company_create(text, text, text);
--> statement-breakpoint
CREATE FUNCTION public.platform_company_create(p_assertion text, p_signature text, p_payload text)
RETURNS TABLE(tenant_id uuid, company_id uuid, replayed boolean, error_code text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb;
  actor text; session_id text; request_id uuid;
  payload_hash text; claimed boolean; profile_inserted boolean; original_hash text; target_tenant uuid; target_company uuid;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'company.create', 'platform.companies.create');
  payload := p_payload::jsonb; actor := assertion->>'actor'; session_id := assertion->>'session';
  request_id := (assertion->>'key')::uuid; payload_hash := assertion->>'payloadHash';
  BEGIN
  INSERT INTO public.platform_company_request AS r (actor_user_id, idempotency_key, payload_hash)
    VALUES (actor, request_id, payload_hash) ON CONFLICT (actor_user_id, idempotency_key) DO NOTHING RETURNING true INTO claimed;
  IF NOT COALESCE(claimed, false) THEN
    SELECT r.payload_hash, r.tenant_id, r.company_id INTO original_hash, target_tenant, target_company
      FROM public.platform_company_request r WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
    IF original_hash IS DISTINCT FROM payload_hash OR target_tenant IS NULL OR target_company IS NULL THEN
      RAISE EXCEPTION 'idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT target_tenant, target_company, true, NULL::text; RETURN;
  END IF;
  target_tenant := gen_random_uuid(); target_company := gen_random_uuid();
  INSERT INTO public.tenant (id, name, status) VALUES (target_tenant, payload->>'name', 'pending');
  INSERT INTO public.company (tenant_id, id, name) VALUES (target_tenant, target_company, payload->>'name');
  INSERT INTO public.company_profile (tenant_id, company_id, legal_name, document, email, phone, whatsapp, website,
    state_registration, municipal_registration, address, city, state, postal_code, country, timezone, currency, locale, ecosystem_id, segment_name)
    VALUES (target_tenant, target_company, payload->>'legalName', payload->>'document', payload->>'email', payload->>'phone', payload->>'whatsapp', payload->>'website',
      payload->>'stateRegistration', payload->>'municipalRegistration', payload->>'address', payload->>'city', payload->>'state', payload->>'postalCode',
      payload->>'country', payload->>'timezone', payload->>'currency', payload->>'locale', payload->>'ecosystemId', payload->>'segmentName')
    ON CONFLICT (document) DO NOTHING RETURNING true INTO profile_inserted;
  IF NOT COALESCE(profile_inserted, false) THEN RAISE EXCEPTION 'company registration conflict' USING ERRCODE = '23505'; END IF;
  UPDATE public.platform_company_request r SET tenant_id=target_tenant, company_id=target_company WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
  INSERT INTO public.platform_company_write_audit (event, actor_user_id, session_id, tenant_id, company_id)
    VALUES ('company_created', actor, session_id, target_tenant, target_company);
  RETURN QUERY SELECT target_tenant, target_company, false, NULL::text;
  EXCEPTION
    WHEN unique_violation THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, false, 'COMPANY_CONFLICT'::text;
    WHEN foreign_key_violation THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, false, 'INVALID_SEGMENT'::text;
    WHEN check_violation OR not_null_violation OR invalid_text_representation THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, false, 'INVALID_COMPANY'::text;
  END;
END;
$$;

--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_create(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_create(text, text, text) TO planora_control;
--> statement-breakpoint
DROP FUNCTION public.platform_company_update(text, text, text);
--> statement-breakpoint
CREATE FUNCTION public.platform_company_update(p_assertion text, p_signature text, p_payload text)
RETURNS TABLE(tenant_id uuid, company_id uuid, version integer, replayed boolean, error_code text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE assertion jsonb; payload jsonb; data jsonb; actor text; request_id uuid; payload_hash text; claimed boolean;
  target_tenant uuid; target_company uuid; existing_tenant uuid; existing_company uuid; original_hash text;
  expected_version integer; actual_version integer; new_version integer; previous_result integer; inserted integer;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'company.update', 'platform.companies.edit');
  BEGIN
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
    RETURN QUERY SELECT existing_tenant,existing_company,previous_result,true,NULL::text; RETURN;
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
  RETURN QUERY SELECT target_tenant,target_company,new_version,false,NULL::text;
  EXCEPTION
    WHEN unique_violation THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::integer, false, 'COMPANY_CONFLICT'::text;
    WHEN foreign_key_violation THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::integer, false, 'INVALID_SEGMENT'::text;
    WHEN serialization_failure THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::integer, false, 'VERSION_CONFLICT'::text;
    WHEN no_data_found THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::integer, false, 'NOT_FOUND'::text;
    WHEN check_violation OR not_null_violation OR invalid_text_representation OR invalid_parameter_value THEN RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::integer, false, 'INVALID_COMPANY'::text;
  END;
END;
$$;

--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_update(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_update(text, text, text) TO planora_control;
