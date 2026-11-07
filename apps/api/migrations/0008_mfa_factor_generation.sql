ALTER TABLE public."user" ADD COLUMN mfa_generation uuid NOT NULL DEFAULT gen_random_uuid();
--> statement-breakpoint
CREATE FUNCTION public.protect_two_factor_secret() RETURNS trigger AS $$
BEGIN
  IF NEW.secret IS DISTINCT FROM OLD.secret OR NEW."userId" IS DISTINCT FROM OLD."userId" THEN
    RAISE EXCEPTION 'two-factor secret is immutable; remove the factor through controlled recovery';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER two_factor_immutable BEFORE UPDATE ON public."twoFactor"
FOR EACH ROW EXECUTE FUNCTION public.protect_two_factor_secret();
--> statement-breakpoint
CREATE FUNCTION public.refresh_factor_generation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public."user" SET mfa_generation = gen_random_uuid() WHERE id = OLD."userId";
    RETURN OLD;
  ELSIF TG_OP = 'INSERT' THEN
    UPDATE public."user" SET mfa_generation = gen_random_uuid() WHERE id = NEW."userId";
  ELSIF NEW.verified IS DISTINCT FROM OLD.verified THEN
    UPDATE public."user" SET mfa_generation = gen_random_uuid() WHERE id = NEW."userId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER two_factor_generation AFTER INSERT OR UPDATE OR DELETE ON public."twoFactor"
FOR EACH ROW EXECUTE FUNCTION public.refresh_factor_generation();
