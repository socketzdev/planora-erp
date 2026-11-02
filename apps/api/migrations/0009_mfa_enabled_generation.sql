CREATE FUNCTION public.refresh_mfa_enabled_generation() RETURNS trigger AS $$
BEGIN
  IF NEW."twoFactorEnabled" IS DISTINCT FROM OLD."twoFactorEnabled" THEN
    NEW.mfa_generation := gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER user_mfa_enabled_generation BEFORE UPDATE OF "twoFactorEnabled" ON public."user"
FOR EACH ROW EXECUTE FUNCTION public.refresh_mfa_enabled_generation();
