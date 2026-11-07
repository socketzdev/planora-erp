CREATE FUNCTION public.protect_platform_role_id() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'platform role identifiers are immutable'; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.protect_platform_role_id() FROM PUBLIC, planora_runtime;
--> statement-breakpoint
CREATE TRIGGER platform_role_id_immutable BEFORE UPDATE OF id ON public.platform_role
FOR EACH ROW EXECUTE FUNCTION public.protect_platform_role_id();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.audit_platform_role_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'platform_role' THEN RAISE EXCEPTION 'invalid audit trigger target'; END IF;
  IF NEW.recovery_only IS DISTINCT FROM OLD.recovery_only THEN
    UPDATE public.platform_role SET policy_generation = gen_random_uuid() WHERE id = NEW.id;
    UPDATE public.platform_administrator SET grant_id = gen_random_uuid()
      WHERE user_id IN (SELECT user_id FROM public.platform_administrator_role WHERE role_id = NEW.id);
    INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason, details)
      VALUES (NULL, 'role_policy_changed', NEW.id, session_user, NULLIF(current_setting('planora.audit_reason', true), ''),
              jsonb_build_object('old_recovery_only', OLD.recovery_only, 'new_recovery_only', NEW.recovery_only));
    INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason, details)
      SELECT user_id, 'role_policy_changed', NEW.id, session_user, NULLIF(current_setting('planora.audit_reason', true), ''),
             jsonb_build_object('old_recovery_only', OLD.recovery_only, 'new_recovery_only', NEW.recovery_only)
      FROM public.platform_administrator_role WHERE role_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.audit_platform_role_policy() FROM PUBLIC, planora_runtime;
