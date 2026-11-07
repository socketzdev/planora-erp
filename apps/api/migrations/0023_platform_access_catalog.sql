DO $$
DECLARE previous_reason text := current_setting('planora.audit_reason', true);
BEGIN
  PERFORM set_config('planora.audit_reason', 'Inclusão da permissão de consulta ao catálogo de acesso.', true);
  INSERT INTO public.platform_permission (code, description)
  VALUES ('platform.access.read', 'Consultar papéis e permissões internas da plataforma');
  INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES
    ('platform_admin', 'platform.access.read'),
    ('security_analyst', 'platform.access.read'),
    ('auditor', 'platform.access.read');
  -- All pending migrations share one transaction; do not label later events with this reason.
  PERFORM set_config('planora.audit_reason', COALESCE(previous_reason, ''), true);
END;
$$;
