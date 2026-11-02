CREATE OR REPLACE FUNCTION public.audit_platform_administrator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE subject text; operation text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_administrator' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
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
REVOKE ALL ON FUNCTION public.audit_platform_administrator() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.audit_platform_role_assignment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE subject text; assigned_role text; operation text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_administrator_role' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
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
REVOKE ALL ON FUNCTION public.audit_platform_role_assignment() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.audit_platform_permission_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE changed_role text; changed_permission text; operation text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_role_permission' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF TG_OP = 'DELETE' THEN changed_role := OLD.role_id; changed_permission := OLD.permission_code; operation := 'permission_removed';
  ELSIF TG_OP = 'INSERT' THEN changed_role := NEW.role_id; changed_permission := NEW.permission_code; operation := 'permission_added';
  ELSE RAISE EXCEPTION 'role permissions must be removed and added, not updated'; END IF;
  UPDATE public.platform_administrator SET grant_id = gen_random_uuid()
    WHERE user_id IN (SELECT user_id FROM public.platform_administrator_role WHERE role_id = changed_role);
  INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, permission_code, actor_db_role, reason)
    VALUES (NULL, operation, changed_role, changed_permission, session_user, NULLIF(current_setting('planora.audit_reason', true), ''));
  INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, permission_code, actor_db_role, reason)
    SELECT user_id, operation, changed_role, changed_permission, session_user, NULLIF(current_setting('planora.audit_reason', true), '')
    FROM public.platform_administrator_role WHERE role_id = changed_role;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.audit_platform_permission_change() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.audit_platform_role_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_role' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF NEW.recovery_only IS DISTINCT FROM OLD.recovery_only THEN
    UPDATE public.platform_administrator SET grant_id = gen_random_uuid()
      WHERE user_id IN (SELECT user_id FROM public.platform_administrator_role WHERE role_id = NEW.id);
    INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason)
      VALUES (NULL, 'role_policy_changed', NEW.id, session_user, NULLIF(current_setting('planora.audit_reason', true), ''));
    INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason)
      SELECT user_id, 'role_policy_changed', NEW.id, session_user, NULLIF(current_setting('planora.audit_reason', true), '')
      FROM public.platform_administrator_role WHERE role_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.audit_platform_role_policy() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
ALTER TABLE public.platform_access_audit ADD COLUMN details jsonb;
--> statement-breakpoint
CREATE FUNCTION public.audit_platform_role_metadata() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE role_key text; operation text; info jsonb;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_role' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF TG_OP = 'DELETE' THEN role_key := OLD.id; operation := 'role_deleted'; info := jsonb_build_object('name', OLD.name, 'recovery_only', OLD.recovery_only);
  ELSIF TG_OP = 'INSERT' THEN role_key := NEW.id; operation := 'role_created'; info := jsonb_build_object('name', NEW.name, 'recovery_only', NEW.recovery_only);
  ELSIF NEW.name IS DISTINCT FROM OLD.name THEN role_key := NEW.id; operation := 'role_renamed'; info := jsonb_build_object('old_name', OLD.name, 'new_name', NEW.name);
  ELSE RETURN NEW; END IF;
  INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason, details)
    VALUES (NULL, operation, role_key, session_user, NULLIF(current_setting('planora.audit_reason', true), ''), info);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.audit_platform_role_metadata() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE TRIGGER platform_role_metadata_audit AFTER INSERT OR UPDATE OR DELETE ON public.platform_role FOR EACH ROW EXECUTE FUNCTION public.audit_platform_role_metadata();
--> statement-breakpoint
CREATE FUNCTION public.audit_platform_permission_metadata() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE permission_key text; operation text; info jsonb;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_permission' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF TG_OP = 'DELETE' THEN permission_key := OLD.code; operation := 'permission_definition_deleted'; info := jsonb_build_object('description', OLD.description);
  ELSIF TG_OP = 'INSERT' THEN permission_key := NEW.code; operation := 'permission_definition_created'; info := jsonb_build_object('description', NEW.description);
  ELSE permission_key := NEW.code; operation := 'permission_definition_updated'; info := jsonb_build_object('old_code', OLD.code, 'old_description', OLD.description, 'new_description', NEW.description); END IF;
  INSERT INTO public.platform_access_audit (subject_user_id, event, permission_code, actor_db_role, reason, details)
    VALUES (NULL, operation, permission_key, session_user, NULLIF(current_setting('planora.audit_reason', true), ''), info);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.audit_platform_permission_metadata() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE TRIGGER platform_permission_metadata_audit AFTER INSERT OR UPDATE OR DELETE ON public.platform_permission FOR EACH ROW EXECUTE FUNCTION public.audit_platform_permission_metadata();
--> statement-breakpoint
CREATE FUNCTION public.reject_platform_security_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'TRUNCATE is not permitted on platform security tables';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reject_platform_security_truncate() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE TRIGGER reject_platform_administrator_truncate BEFORE TRUNCATE ON public.platform_administrator FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
CREATE TRIGGER reject_platform_administrator_role_truncate BEFORE TRUNCATE ON public.platform_administrator_role FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
CREATE TRIGGER reject_platform_role_permission_truncate BEFORE TRUNCATE ON public.platform_role_permission FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
CREATE TRIGGER reject_platform_role_truncate BEFORE TRUNCATE ON public.platform_role FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
CREATE TRIGGER reject_platform_permission_truncate BEFORE TRUNCATE ON public.platform_permission FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
CREATE TRIGGER reject_platform_access_audit_truncate BEFORE TRUNCATE ON public.platform_access_audit FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_security_truncate();
--> statement-breakpoint
UPDATE public.platform_administrator SET grant_id = gen_random_uuid() WHERE user_id IN (SELECT user_id FROM public.platform_administrator_role);
--> statement-breakpoint
INSERT INTO public.platform_access_audit (subject_user_id,event,role_id,actor_db_role,reason) SELECT user_id,'role_baseline_recorded',role_id,session_user,'Registro inicial de vínculos existentes; não representa o ator original.' FROM public.platform_administrator_role;
--> statement-breakpoint
INSERT INTO public.platform_access_audit (subject_user_id,event,role_id,permission_code,actor_db_role,reason) SELECT NULL,'permission_baseline_recorded',role_id,permission_code,session_user,'Registro inicial de permissões existentes; não representa o ator original.' FROM public.platform_role_permission;
