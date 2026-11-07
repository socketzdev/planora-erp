DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de consulta a dados cadastrais detalhados.', true);
  INSERT INTO public.platform_permission (code, description) VALUES ('platform.companies.details.read', 'Consultar dados cadastrais detalhados de empresas');
  INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ('platform_admin', 'platform.companies.details.read');
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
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
