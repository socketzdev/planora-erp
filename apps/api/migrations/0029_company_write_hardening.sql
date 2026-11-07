-- Harden signed writes against credential revocation and sensitive uniqueness details.
CREATE FUNCTION public.check_platform_permission(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text, p_permission text)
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
      WHERE ar.user_id = p_actor AND rp.permission_code = p_permission
  ) THEN RAISE EXCEPTION 'company access denied' USING ERRCODE = '42501'; END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.check_platform_permission(text, text, uuid, uuid, text, text) FROM PUBLIC, planora_runtime, planora_control;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_platform_company_access(p_actor text, p_session text, p_grant uuid, p_mfa uuid, p_roles text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM public.check_platform_permission(p_actor, p_session, p_grant, p_mfa, p_roles, 'platform.companies.read');
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_company_create(p_assertion text, p_signature text, p_payload text)
RETURNS TABLE(tenant_id uuid, company_id uuid, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; signing_key bytea; expected bytea; received bytea; difference integer := 0; i integer;
  actor text; session_id text; key_id uuid; nonce_id uuid; request_id uuid; grant_id uuid; mfa_id uuid; issued_at bigint;
  payload_hash text; claimed boolean; profile_inserted boolean; original_hash text; target_tenant uuid; target_company uuid;
BEGIN
  IF p_assertion IS NULL OR length(p_assertion) > 8192 OR p_payload IS NULL OR length(p_payload) > 16384 OR
     p_signature IS NULL OR p_signature !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501';
  END IF;
  BEGIN assertion := p_assertion::jsonb; payload := p_payload::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END;
  IF jsonb_typeof(assertion) <> 'object' OR jsonb_typeof(payload) <> 'object' OR
     assertion->>'version' IS DISTINCT FROM '1' OR assertion->>'action' IS DISTINCT FROM 'company.create' OR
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
  PERFORM public.check_platform_permission(actor, session_id, grant_id, mfa_id, assertion->>'roles', 'platform.companies.create');
  DELETE FROM public.platform_write_nonce n WHERE n.created_at < clock_timestamp() - interval '5 minutes';
  INSERT INTO public.platform_write_nonce (key_id, nonce) VALUES (key_id, nonce_id) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.platform_company_request AS r (actor_user_id, idempotency_key, payload_hash)
    VALUES (actor, request_id, payload_hash) ON CONFLICT (actor_user_id, idempotency_key) DO NOTHING RETURNING true INTO claimed;
  IF NOT COALESCE(claimed, false) THEN
    SELECT r.payload_hash, r.tenant_id, r.company_id INTO original_hash, target_tenant, target_company
      FROM public.platform_company_request r WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
    IF original_hash IS DISTINCT FROM payload_hash OR target_tenant IS NULL OR target_company IS NULL THEN
      RAISE EXCEPTION 'idempotency conflict' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT target_tenant, target_company, true; RETURN;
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
  RETURN QUERY SELECT target_tenant, target_company, false;
END;
$$;
