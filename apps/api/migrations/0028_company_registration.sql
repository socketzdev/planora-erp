-- Existing tenants remain unchanged; new registrations start without operational access.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
--> statement-breakpoint
ALTER TABLE public.tenant DROP CONSTRAINT tenant_status_check;
--> statement-breakpoint
ALTER TABLE public.tenant ADD CONSTRAINT tenant_status_check CHECK (status IN ('pending', 'active', 'suspended'));
--> statement-breakpoint
CREATE TABLE public.company_profile (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  legal_name text,
  document text UNIQUE CHECK (document IS NULL OR document ~ '^(\d{11}|\d{14})$'),
  email text NOT NULL,
  phone text,
  whatsapp text,
  website text,
  state_registration text,
  municipal_registration text,
  address text,
  city text,
  state text,
  postal_code text,
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  timezone text NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  locale text NOT NULL,
  ecosystem_id text NOT NULL,
  segment_name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, company_id),
  FOREIGN KEY (tenant_id, company_id) REFERENCES public.company(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (ecosystem_id, segment_name) REFERENCES public.platform_segment(ecosystem_id, name) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE public.platform_write_key (
  id uuid PRIMARY KEY,
  secret bytea NOT NULL CHECK (octet_length(secret) = 32),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE public.platform_write_nonce (
  key_id uuid NOT NULL REFERENCES public.platform_write_key(id) ON DELETE CASCADE,
  nonce uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (key_id, nonce)
);
--> statement-breakpoint
CREATE INDEX platform_write_nonce_expiry_idx ON public.platform_write_nonce(created_at);
--> statement-breakpoint
CREATE TABLE public.platform_company_request (
  actor_user_id text NOT NULL,
  idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  tenant_id uuid,
  company_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_user_id, idempotency_key),
  CHECK ((tenant_id IS NULL) = (company_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE public.platform_company_write_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event text NOT NULL CHECK (event IN ('company_created')),
  actor_user_id text NOT NULL,
  session_id text NOT NULL,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.company_profile, public.platform_write_key, public.platform_write_nonce, public.platform_company_request, public.platform_company_write_audit FROM PUBLIC, planora_runtime, planora_control;
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de cadastro de empresas.', true);
  INSERT INTO public.platform_permission (code, description) VALUES ('platform.companies.create', 'Cadastrar empresas pendentes');
  INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ('platform_admin', 'platform.companies.create');
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_company_create(p_assertion text, p_signature text, p_payload text)
RETURNS TABLE(tenant_id uuid, company_id uuid, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; signing_key bytea; expected bytea; received bytea; difference integer := 0; i integer;
  actor text; session_id text; key_id uuid; nonce_id uuid; request_id uuid; grant_id uuid; mfa_id uuid; issued_at bigint;
  payload_hash text; claimed boolean; original_hash text; target_tenant uuid; target_company uuid;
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
  SELECT k.secret INTO signing_key FROM public.platform_write_key k WHERE k.id = key_id AND k.enabled;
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
  PERFORM public.check_platform_company_access(actor, session_id, grant_id, mfa_id, assertion->>'roles');
  IF NOT EXISTS (
    SELECT 1 FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id=ar.role_id AND NOT r.recovery_only
      JOIN public.platform_role_permission rp ON rp.role_id=r.id
      WHERE ar.user_id=actor AND rp.permission_code='platform.companies.create'
  ) THEN RAISE EXCEPTION 'write access denied' USING ERRCODE = '42501'; END IF;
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
      payload->>'country', payload->>'timezone', payload->>'currency', payload->>'locale', payload->>'ecosystemId', payload->>'segmentName');
  UPDATE public.platform_company_request r SET tenant_id=target_tenant, company_id=target_company WHERE r.actor_user_id=actor AND r.idempotency_key=request_id;
  INSERT INTO public.platform_company_write_audit (event, actor_user_id, session_id, tenant_id, company_id)
    VALUES ('company_created', actor, session_id, target_tenant, target_company);
  RETURN QUERY SELECT target_tenant, target_company, false;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_company_create(text, text, text) FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_company_create(text, text, text) TO planora_control;
