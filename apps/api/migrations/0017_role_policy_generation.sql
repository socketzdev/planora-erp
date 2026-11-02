ALTER TABLE public.platform_role ADD COLUMN policy_generation uuid NOT NULL DEFAULT gen_random_uuid();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.audit_platform_permission_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE changed_role text; changed_permission text; operation text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_role_permission' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF TG_OP = 'DELETE' THEN changed_role := OLD.role_id; changed_permission := OLD.permission_code; operation := 'permission_removed';
  ELSIF TG_OP = 'INSERT' THEN changed_role := NEW.role_id; changed_permission := NEW.permission_code; operation := 'permission_added';
  ELSE RAISE EXCEPTION 'role permissions must be removed and added, not updated'; END IF;
  UPDATE public.platform_role SET policy_generation = gen_random_uuid() WHERE id = changed_role;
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
    UPDATE public.platform_role SET policy_generation = gen_random_uuid() WHERE id = NEW.id;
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
