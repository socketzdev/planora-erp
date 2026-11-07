ALTER TABLE public.platform_administrator ADD COLUMN grant_id uuid NOT NULL DEFAULT gen_random_uuid();
--> statement-breakpoint
CREATE FUNCTION public.refresh_platform_grant_id() RETURNS trigger AS $$
BEGIN
  IF NEW.enabled IS DISTINCT FROM OLD.enabled THEN
    NEW.grant_id := gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER platform_administrator_grant_changed BEFORE UPDATE OF enabled ON public.platform_administrator
FOR EACH ROW EXECUTE FUNCTION public.refresh_platform_grant_id();
