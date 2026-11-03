CREATE FUNCTION public.lock_platform_administrator_subject() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE subjects text[]; locked record;
BEGIN
  IF TG_OP='INSERT' THEN subjects:=ARRAY[NEW.user_id];
  ELSIF TG_OP='DELETE' THEN subjects:=ARRAY[OLD.user_id];
  ELSE subjects:=ARRAY[OLD.user_id,NEW.user_id]; END IF;
  -- Fail fast instead of deadlocking with a concurrent user deletion or tenant read.
  FOR locked IN SELECT u.id FROM public."user" u WHERE u.id=ANY(subjects) ORDER BY u.id FOR UPDATE NOWAIT
  LOOP NULL; END LOOP;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lock_platform_administrator_subject() FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE TRIGGER platform_administrator_subject_lock BEFORE INSERT OR UPDATE OR DELETE ON public.platform_administrator
  FOR EACH ROW EXECUTE FUNCTION public.lock_platform_administrator_subject();
