ALTER TABLE public."user" ADD COLUMN "twoFactorEnabled" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE public."twoFactor" (
  id text PRIMARY KEY,
  secret text NOT NULL,
  "backupCodes" text NOT NULL,
  "userId" text NOT NULL UNIQUE REFERENCES public."user"(id) ON DELETE CASCADE,
  verified boolean NOT NULL DEFAULT true,
  "failedVerificationCount" integer NOT NULL DEFAULT 0,
  "lockedUntil" timestamptz
);
--> statement-breakpoint
CREATE TABLE public.platform_mfa_attempt (
  user_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  attempts integer NOT NULL,
  window_start timestamptz NOT NULL
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public."twoFactor" TO planora_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.platform_mfa_attempt TO planora_runtime;
