-- Vínculo do responsável pela empresa pendente: pedido administrativo com aceite do indicado.
-- O vínculo só é efetivado quando a pessoa designada confirma no próprio acesso; sem convite
-- de entrega, o operador informa o link /vincular ao responsável. A empresa permanece
-- pendente até o provisionamento concluir; o vínculo libera apenas a etapa de responsável.
ALTER TABLE public.platform_provision_event DROP CONSTRAINT platform_provision_event_event_check;
--> statement-breakpoint
ALTER TABLE public.platform_provision_event ADD CONSTRAINT platform_provision_event_event_check
  CHECK (event IN ('queued','claimed','retry_scheduled','blocked','failed','retry_requested','owner_linked','owner_refused','owner_revoked'));
--> statement-breakpoint
ALTER TABLE public.platform_provision_event DROP CONSTRAINT provision_retry_actor_check;
--> statement-breakpoint
ALTER TABLE public.platform_provision_event ADD CONSTRAINT provision_actor_check
  CHECK (event NOT IN ('retry_requested','owner_linked','owner_refused','owner_revoked') OR actor_user_id IS NOT NULL);
--> statement-breakpoint
CREATE TABLE public.platform_owner_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','refused','revoked')),
  request_key uuid NOT NULL,
  created_by text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  resolved_by text REFERENCES public."user"(id) ON DELETE CASCADE,
  resolved_at timestamptz,
  CONSTRAINT platform_owner_link_company_fk FOREIGN KEY (tenant_id, company_id)
    REFERENCES public.company(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT platform_owner_link_resolution CHECK (status = 'pending' OR (resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX platform_owner_link_active_unique ON public.platform_owner_link (tenant_id, company_id)
  WHERE status IN ('pending', 'accepted');
--> statement-breakpoint
CREATE UNIQUE INDEX platform_owner_link_request_unique ON public.platform_owner_link (tenant_id, company_id, created_by, request_key);
--> statement-breakpoint
CREATE INDEX platform_owner_link_mine_idx ON public.platform_owner_link (user_id, expires_at) WHERE status = 'pending';
--> statement-breakpoint
-- Sem chave estrangeira propositalmente: a trilha sobrevive à exclusão do vínculo.
CREATE TABLE public.platform_owner_mutation (
  actor_user_id text NOT NULL,
  idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  link_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_user_id, idempotency_key)
);
--> statement-breakpoint
CREATE TABLE public.platform_owner_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created','accepted','refused','revoked')),
  actor_user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de vínculo de responsável.', true);
  INSERT INTO public.platform_permission (code, description)
    VALUES ('platform.companies.owner', 'Indicar ou revogar o responsável de uma empresa');
  INSERT INTO public.platform_role_permission (role_id, permission_code)
    VALUES ('platform_admin', 'platform.companies.owner');
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
END;
$$;
--> statement-breakpoint
ALTER TABLE public.platform_owner_link ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_owner_link FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_owner_mutation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_owner_mutation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_owner_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_owner_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY owner_link_maintenance ON public.platform_owner_link FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY owner_mutation_maintenance ON public.platform_owner_mutation FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY owner_audit_maintenance ON public.platform_owner_audit FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
REVOKE ALL ON public.platform_owner_link, public.platform_owner_mutation, public.platform_owner_audit
  FROM PUBLIC, planora_runtime, planora_control, planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_owner_link_create(p_assertion text, p_signature text, p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; mutation public.platform_owner_mutation%ROWTYPE;
  target_tenant uuid; target_company uuid; target_email text; target_user text; new_link uuid;
  payload_hash text; payload_key uuid;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'owner.link', 'platform.companies.owner');
  payload := p_payload::jsonb;
  payload_hash := encode(sha256(convert_to(p_payload, 'UTF8')), 'hex');
  payload_key := (assertion->>'key')::uuid;
  IF COALESCE(payload->>'tenantId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(payload->>'companyId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid company reference' USING ERRCODE = '22023';
  END IF;
  target_tenant := (payload->>'tenantId')::uuid; target_company := (payload->>'companyId')::uuid;
  target_email := lower(btrim(COALESCE(payload->>'email', '')));
  IF target_email = '' OR length(target_email) > 254 OR target_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'invalid owner reference' USING ERRCODE = '22023';
  END IF;
  SELECT m.* INTO mutation FROM public.platform_owner_mutation m
    WHERE m.actor_user_id = assertion->>'actor' AND m.idempotency_key = payload_key;
  IF FOUND THEN
    IF mutation.payload_hash IS DISTINCT FROM payload_hash THEN RETURN jsonb_build_object('error', 'conflict'); END IF;
    RETURN jsonb_build_object('linkId', mutation.link_id, 'replayed', true);
  END IF;
  PERFORM 1 FROM public.tenant t WHERE t.id = target_tenant AND t.status = 'pending' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'conflict'); END IF;
  PERFORM 1 FROM public.company c WHERE c.tenant_id = target_tenant AND c.id = target_company FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  SELECT u.id INTO target_user FROM public."user" u WHERE lower(u.email) = target_email LIMIT 1;
  IF target_user IS NULL THEN RETURN jsonb_build_object('error', 'user_not_found'); END IF;
  INSERT INTO public.platform_owner_link (tenant_id, company_id, user_id, request_key, created_by, expires_at)
    VALUES (target_tenant, target_company, target_user, payload_key, assertion->>'actor', clock_timestamp() + interval '30 days')
    RETURNING id INTO new_link;
  INSERT INTO public.platform_owner_mutation (actor_user_id, idempotency_key, payload_hash, link_id)
    VALUES (assertion->>'actor', payload_key, payload_hash, new_link);
  INSERT INTO public.platform_owner_audit (link_id, tenant_id, company_id, action, actor_user_id)
    VALUES (new_link, target_tenant, target_company, 'created', assertion->>'actor');
  RETURN jsonb_build_object('linkId', new_link, 'replayed', false);
EXCEPTION WHEN unique_violation THEN
  SELECT m.* INTO mutation FROM public.platform_owner_mutation m
    WHERE m.actor_user_id = assertion->>'actor' AND m.idempotency_key = payload_key;
  IF FOUND AND mutation.payload_hash = payload_hash THEN
    RETURN jsonb_build_object('linkId', mutation.link_id, 'replayed', true);
  END IF;
  RETURN jsonb_build_object('error', 'active_exists');
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_owner_link_revoke(p_assertion text, p_signature text, p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  assertion jsonb; payload jsonb; mutation public.platform_owner_mutation%ROWTYPE;
  target_tenant uuid; target_company uuid; link public.platform_owner_link%ROWTYPE;
  payload_hash text; payload_key uuid;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'owner.revoke', 'platform.companies.owner');
  payload := p_payload::jsonb;
  payload_hash := encode(sha256(convert_to(p_payload, 'UTF8')), 'hex');
  payload_key := (assertion->>'key')::uuid;
  IF COALESCE(payload->>'tenantId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR
     COALESCE(payload->>'companyId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid company reference' USING ERRCODE = '22023';
  END IF;
  target_tenant := (payload->>'tenantId')::uuid; target_company := (payload->>'companyId')::uuid;
  SELECT m.* INTO mutation FROM public.platform_owner_mutation m
    WHERE m.actor_user_id = assertion->>'actor' AND m.idempotency_key = payload_key;
  IF FOUND THEN
    IF mutation.payload_hash IS DISTINCT FROM payload_hash THEN RETURN jsonb_build_object('error', 'conflict'); END IF;
    RETURN jsonb_build_object('linkId', mutation.link_id, 'replayed', true);
  END IF;
  PERFORM 1 FROM public.company c WHERE c.tenant_id = target_tenant AND c.id = target_company FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  SELECT * INTO link FROM public.platform_owner_link l
    WHERE l.tenant_id = target_tenant AND l.company_id = target_company AND l.status IN ('pending', 'accepted')
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  UPDATE public.platform_owner_link SET status = 'revoked', resolved_by = assertion->>'actor', resolved_at = clock_timestamp()
    WHERE id = link.id;
  IF link.status = 'accepted' THEN
    DELETE FROM public.membership_branch_scope WHERE tenant_id = target_tenant AND company_id = target_company AND user_id = link.user_id;
    DELETE FROM public.membership_company_scope WHERE tenant_id = target_tenant AND company_id = target_company AND user_id = link.user_id;
    UPDATE public.platform_provision_step s SET state = 'waiting', updated_at = clock_timestamp()
      FROM public.platform_provision_job j
      WHERE j.id = s.job_id AND j.tenant_id = target_tenant AND j.company_id = target_company AND s.step = 'owner' AND s.state = 'completed';
  END IF;
  UPDATE public.platform_provision_job SET blocked_reason = 'OWNER_AND_PLAN_REQUIRED', updated_at = clock_timestamp()
    WHERE tenant_id = target_tenant AND company_id = target_company AND state = 'blocked' AND blocked_reason = 'PLAN_REQUIRED';
  INSERT INTO public.platform_owner_mutation (actor_user_id, idempotency_key, payload_hash, link_id)
    VALUES (assertion->>'actor', payload_key, payload_hash, link.id);
  INSERT INTO public.platform_owner_audit (link_id, tenant_id, company_id, action, actor_user_id)
    VALUES (link.id, target_tenant, target_company, 'revoked', assertion->>'actor');
  INSERT INTO public.platform_provision_event (job_id, event, actor_user_id)
    SELECT j.id, 'owner_revoked', assertion->>'actor' FROM public.platform_provision_job j
    WHERE j.tenant_id = target_tenant AND j.company_id = target_company;
  RETURN jsonb_build_object('linkId', link.id, 'replayed', false);
EXCEPTION WHEN unique_violation THEN
  SELECT m.* INTO mutation FROM public.platform_owner_mutation m
    WHERE m.actor_user_id = assertion->>'actor' AND m.idempotency_key = payload_key;
  IF FOUND AND mutation.payload_hash = payload_hash THEN
    RETURN jsonb_build_object('linkId', mutation.link_id, 'replayed', true);
  END IF;
  RETURN jsonb_build_object('error', 'conflict');
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_owner_mine(p_user_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  IF session_user <> 'planora_runtime' THEN RAISE EXCEPTION 'access denied' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', l.id, 'companyName', c.name, 'createdAt', l.created_at, 'expiresAt', l.expires_at) ORDER BY l.created_at),
      '[]'::jsonb)
    INTO result
    FROM public.platform_owner_link l
    JOIN public.company c ON c.tenant_id = l.tenant_id AND c.id = l.company_id
    WHERE l.user_id = p_user_id AND l.status = 'pending' AND l.expires_at > clock_timestamp();
  RETURN result;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_owner_link_accept(p_link_id uuid, p_user_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  link public.platform_owner_link%ROWTYPE; membership_status text;
BEGIN
  IF session_user <> 'planora_runtime' THEN RAISE EXCEPTION 'access denied' USING ERRCODE = '42501'; END IF;
  SELECT * INTO link FROM public.platform_owner_link WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF link.user_id <> p_user_id THEN RETURN 'conflict'; END IF;
  IF link.status = 'accepted' AND link.resolved_by = p_user_id THEN RETURN 'accepted'; END IF;
  IF link.status <> 'pending' THEN RETURN 'conflict'; END IF;
  IF link.expires_at <= clock_timestamp() THEN RETURN 'expired'; END IF;
  PERFORM 1 FROM public.tenant t WHERE t.id = link.tenant_id AND t.status = 'pending' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN 'conflict'; END IF;
  SELECT m.status INTO membership_status FROM public.tenant_membership m
    WHERE m.tenant_id = link.tenant_id AND m.user_id = p_user_id FOR SHARE NOWAIT;
  IF NOT FOUND THEN
    INSERT INTO public.tenant_membership (tenant_id, user_id, status) VALUES (link.tenant_id, p_user_id, 'active');
  ELSIF membership_status = 'suspended' THEN
    RETURN 'membership_suspended';
  END IF;
  INSERT INTO public.membership_company_scope (tenant_id, user_id, company_id)
    VALUES (link.tenant_id, p_user_id, link.company_id) ON CONFLICT DO NOTHING;
  INSERT INTO public.membership_branch_scope (tenant_id, user_id, company_id, branch_id)
    SELECT link.tenant_id, p_user_id, link.company_id, b.id
    FROM public.branch b
    WHERE b.tenant_id = link.tenant_id AND b.company_id = link.company_id
    ON CONFLICT DO NOTHING;
  UPDATE public.platform_owner_link SET status = 'accepted', resolved_by = p_user_id, resolved_at = clock_timestamp()
    WHERE id = link.id;
  UPDATE public.platform_provision_step s SET state = 'completed', updated_at = clock_timestamp()
    FROM public.platform_provision_job j
    WHERE j.id = s.job_id AND j.tenant_id = link.tenant_id AND j.company_id = link.company_id
      AND s.step = 'owner' AND s.state = 'waiting';
  UPDATE public.platform_provision_job SET blocked_reason = 'PLAN_REQUIRED', updated_at = clock_timestamp()
    WHERE tenant_id = link.tenant_id AND company_id = link.company_id
      AND state = 'blocked' AND blocked_reason = 'OWNER_AND_PLAN_REQUIRED';
  INSERT INTO public.platform_provision_event (job_id, event, actor_user_id)
    SELECT j.id, 'owner_linked', p_user_id FROM public.platform_provision_job j
    WHERE j.tenant_id = link.tenant_id AND j.company_id = link.company_id;
  INSERT INTO public.platform_owner_audit (link_id, tenant_id, company_id, action, actor_user_id)
    VALUES (link.id, link.tenant_id, link.company_id, 'accepted', p_user_id);
  RETURN 'accepted';
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.platform_owner_link_refuse(p_link_id uuid, p_user_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  link public.platform_owner_link%ROWTYPE;
BEGIN
  IF session_user <> 'planora_runtime' THEN RAISE EXCEPTION 'access denied' USING ERRCODE = '42501'; END IF;
  SELECT * INTO link FROM public.platform_owner_link WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF link.user_id <> p_user_id THEN RETURN 'conflict'; END IF;
  IF link.status = 'refused' AND link.resolved_by = p_user_id THEN RETURN 'refused'; END IF;
  IF link.status <> 'pending' THEN RETURN 'conflict'; END IF;
  UPDATE public.platform_owner_link SET status = 'refused', resolved_by = p_user_id, resolved_at = clock_timestamp()
    WHERE id = link.id;
  INSERT INTO public.platform_provision_event (job_id, event, actor_user_id)
    SELECT j.id, 'owner_refused', p_user_id FROM public.platform_provision_job j
    WHERE j.tenant_id = link.tenant_id AND j.company_id = link.company_id;
  INSERT INTO public.platform_owner_audit (link_id, tenant_id, company_id, action, actor_user_id)
    VALUES (link.id, link.tenant_id, link.company_id, 'refused', p_user_id);
  RETURN 'refused';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.platform_company_details(p_assertion text, p_signature text, p_payload text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE assertion jsonb; payload jsonb; target_tenant uuid; target_company uuid; result jsonb;
BEGIN
  assertion := public.verify_platform_company_request(p_assertion, p_signature, p_payload, 'company.details', 'platform.companies.details.read');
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
    'country',p.country,'timezone',p.timezone,'currency',p.currency,'locale',p.locale,'ecosystemId',p.ecosystem_id,'segmentName',p.segment_name,
    'provisioning',(SELECT jsonb_build_object('state',j.state,'blockedReason',j.blocked_reason,'updatedAt',j.updated_at,
      'steps',COALESCE((SELECT jsonb_agg(jsonb_build_object('step',s.step,'state',s.state) ORDER BY s.position)
        FROM public.platform_provision_step s WHERE s.job_id=j.id),'[]'::jsonb))
      FROM public.platform_provision_job j WHERE j.tenant_id=c.tenant_id AND j.company_id=c.id),
    'ownerLink',(SELECT jsonb_build_object('state',l.status,'email',u.email,'createdAt',l.created_at,'resolvedAt',l.resolved_at)
      FROM public.platform_owner_link l JOIN public."user" u ON u.id = l.user_id
      WHERE l.tenant_id = c.tenant_id AND l.company_id = c.id
      ORDER BY l.created_at DESC LIMIT 1))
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
        to_regprocedure('public.platform_owner_link_create(text,text,text)')::oid,
        to_regprocedure('public.platform_owner_link_revoke(text,text,text)')::oid,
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
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owner_link_create(text,text,text) FROM PUBLIC, planora_runtime, planora_worker;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owner_link_revoke(text,text,text) FROM PUBLIC, planora_runtime, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_owner_link_create(text,text,text) TO planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_owner_link_revoke(text,text,text) TO planora_control;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owner_mine(text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owner_link_accept(uuid,text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_owner_link_refuse(uuid,text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_owner_mine(text) TO planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_owner_link_accept(uuid,text) TO planora_runtime;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_owner_link_refuse(uuid,text) TO planora_runtime;
