-- Runtime may still VALIDATE sessions with SELECT; it may no longer create, mutate
-- or delete identity records. All account/session/factor writes use a distinct login.
-- The role must be provisioned by infrastructure BEFORE this migration.
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='planora_identity')
 THEN RAISE EXCEPTION 'planora_identity role must exist before migration';
 END IF;
END;
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO planora_identity;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON public."user",public.account,public.session,
 public.verification,public."rateLimit",public."twoFactor" TO planora_identity;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON public.planora_invitation,public.planora_invitation_rate TO planora_identity;
--> statement-breakpoint
REVOKE INSERT,UPDATE,DELETE ON public."user",public.account,public.session,
 public.verification,public."rateLimit",public."twoFactor",
 public.planora_invitation,public.planora_invitation_rate FROM planora_runtime;
--> statement-breakpoint
-- Password hashes, social tokens, verification tokens and rate-limit state are
-- internal to the identity writer and must never be readable by the Food runtime.
REVOKE SELECT ON public.account,public.verification,public."rateLimit",
 public.planora_invitation,public.planora_invitation_rate FROM planora_runtime;
