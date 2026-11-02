CREATE TABLE public.platform_role (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  recovery_only boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE TABLE public.platform_permission (
  code text PRIMARY KEY,
  description text NOT NULL
);
--> statement-breakpoint
CREATE TABLE public.platform_role_permission (
  role_id text NOT NULL REFERENCES public.platform_role(id) ON DELETE RESTRICT,
  permission_code text NOT NULL REFERENCES public.platform_permission(code) ON DELETE RESTRICT,
  PRIMARY KEY (role_id, permission_code)
);
--> statement-breakpoint
CREATE TABLE public.platform_administrator_role (
  user_id text NOT NULL REFERENCES public.platform_administrator(user_id) ON DELETE CASCADE,
  role_id text NOT NULL REFERENCES public.platform_role(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);
--> statement-breakpoint
CREATE TABLE public.platform_access_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_user_id text NOT NULL,
  event text NOT NULL,
  role_id text,
  actor_db_role text NOT NULL DEFAULT session_user,
  reason text,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
INSERT INTO public.platform_role (id, name, recovery_only) VALUES
 ('platform_admin','Administrador da Plataforma',false),
 ('finance_admin','Administrador Financeiro',false),
 ('commercial_admin','Administrador Comercial',false),
 ('technical_admin','Administrador Técnico',false),
 ('support_operator','Operador de Suporte',false),
 ('security_analyst','Analista de Segurança',false),
 ('product_manager','Gestor de Produto',false),
 ('auditor','Auditor',false),
 ('root_recovery','Root SuperAdmin de recuperação',true);
--> statement-breakpoint
INSERT INTO public.platform_permission (code, description) VALUES
 ('platform.overview.read','Consultar a visão geral da plataforma'),
 ('platform.catalog.read','Consultar o catálogo de ecossistemas e módulos');
--> statement-breakpoint
INSERT INTO public.platform_role_permission (role_id, permission_code)
SELECT id, 'platform.overview.read' FROM public.platform_role WHERE recovery_only = false;
--> statement-breakpoint
INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES
 ('platform_admin','platform.catalog.read'), ('product_manager','platform.catalog.read');
--> statement-breakpoint
INSERT INTO public.platform_administrator_role (user_id, role_id)
SELECT user_id, 'platform_admin' FROM public.platform_administrator;
--> statement-breakpoint
CREATE FUNCTION public.audit_platform_administrator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE subject text; operation text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.enabled IS NOT DISTINCT FROM OLD.enabled THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' THEN subject := OLD.user_id; operation := 'administrator_removed';
  ELSIF TG_OP = 'INSERT' THEN subject := NEW.user_id; operation := 'administrator_added';
  ELSIF NEW.enabled THEN subject := NEW.user_id; operation := 'administrator_enabled';
  ELSE subject := NEW.user_id; operation := 'administrator_disabled'; END IF;
  INSERT INTO public.platform_access_audit (subject_user_id, event, actor_db_role, reason)
    VALUES (subject, operation, session_user, NULLIF(current_setting('planora.audit_reason', true), ''));
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER platform_administrator_audit AFTER INSERT OR UPDATE OR DELETE ON public.platform_administrator
FOR EACH ROW EXECUTE FUNCTION public.audit_platform_administrator();
--> statement-breakpoint
CREATE FUNCTION public.audit_platform_role_assignment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE subject text; assigned_role text; operation text;
BEGIN
  IF TG_OP = 'DELETE' THEN subject := OLD.user_id; assigned_role := OLD.role_id; operation := 'role_removed';
  ELSIF TG_OP = 'INSERT' THEN subject := NEW.user_id; assigned_role := NEW.role_id; operation := 'role_added';
  ELSE RAISE EXCEPTION 'role assignments must be removed and added, not updated'; END IF;
  UPDATE public.platform_administrator SET grant_id = gen_random_uuid() WHERE user_id = subject;
  INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason)
    VALUES (subject, operation, assigned_role, session_user, NULLIF(current_setting('planora.audit_reason', true), ''));
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER platform_administrator_role_audit AFTER INSERT OR UPDATE OR DELETE ON public.platform_administrator_role
FOR EACH ROW EXECUTE FUNCTION public.audit_platform_role_assignment();
--> statement-breakpoint
REVOKE ALL ON public.platform_access_audit FROM PUBLIC, planora_runtime;
--> statement-breakpoint
GRANT SELECT ON public.platform_role, public.platform_permission, public.platform_role_permission, public.platform_administrator_role TO planora_runtime;
