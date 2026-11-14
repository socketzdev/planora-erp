-- Official Better Auth passkey plugin v1.7.14. Identity writer only.
CREATE TABLE public.passkey (
 id text PRIMARY KEY, name text, "publicKey" text NOT NULL,
 "userId" text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 "credentialID" text NOT NULL UNIQUE,
 counter integer NOT NULL CHECK(counter>=0),
 "deviceType" text NOT NULL, "backedUp" boolean NOT NULL,
 transports text, "createdAt" timestamptz, aaguid text
);
--> statement-breakpoint
CREATE INDEX passkey_userId_idx ON public.passkey("userId");
--> statement-breakpoint
CREATE TABLE public.planora_passkey_stepup_throttle(
 key text PRIMARY KEY CHECK(key ~ '^[a-f0-9]{64}$'),
 attempts integer NOT NULL CHECK(attempts>=0),
 window_start timestamptz NOT NULL
);
--> statement-breakpoint
REVOKE ALL ON public.passkey,public.planora_passkey_stepup_throttle FROM
 PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.passkey,public.planora_passkey_stepup_throttle TO planora_identity;
