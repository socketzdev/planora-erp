-- Additive identity migration: never change an existing user ID, credential or session.
-- Only numbers with separately established ownership may be marked verified.
ALTER TABLE public."user"
  ADD COLUMN "phoneNumber" text,
  ADD COLUMN "phoneNumberVerified" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE public."user"
  ADD CONSTRAINT planora_user_phone_e164 CHECK ("phoneNumber" IS NULL OR "phoneNumber" ~ '^[+][1-9][0-9]{7,14}$'),
  ADD CONSTRAINT planora_user_phone_verified_requires_number CHECK (NOT "phoneNumberVerified" OR "phoneNumber" IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX planora_user_phone_unique_idx ON public."user" ("phoneNumber") WHERE "phoneNumber" IS NOT NULL;
),
  ADD CONSTRAINT planora_user_phone_verified_requires_number CHECK (NOT "phoneNumberVerified" OR "phoneNumber" IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX planora_user_phone_unique_idx ON public."user" ("phoneNumber") WHERE "phoneNumber" IS NOT NULL;
