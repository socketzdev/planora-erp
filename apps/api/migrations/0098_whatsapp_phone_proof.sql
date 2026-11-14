-- Proof of possession remains pending until a signed Meta inbound event is
-- matched to the *same* logged-in user and session. Identity writer only.
CREATE TABLE public.planora_phone_verification (
 id uuid PRIMARY KEY,
 user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
 session_id text NOT NULL REFERENCES public.session(id) ON DELETE CASCADE,
 phone text NOT NULL CHECK (phone ~ '^[+][1-9][0-9]{7,14}$'),
 challenge_hash text NOT NULL UNIQUE CHECK (challenge_hash ~ '^[a-f0-9]{64}$'),
 ip_key text NOT NULL CHECK (ip_key ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 verified_at timestamptz,
 consumed_at timestamptz,
 CHECK (expires_at > created_at AND expires_at <= created_at + interval '5 minutes'),
 CHECK (verified_at IS NULL OR verified_at >= created_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX planora_phone_one_active_per_user ON public.planora_phone_verification(user_id) WHERE consumed_at IS NULL;
--> statement-breakpoint
CREATE INDEX planora_phone_verification_phone_recent ON public.planora_phone_verification(phone,created_at DESC);
--> statement-breakpoint
CREATE TABLE public.planora_phone_webhook_dedup (
 message_hash text PRIMARY KEY CHECK (message_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE TABLE public.planora_phone_proof_throttle (
 key text PRIMARY KEY CHECK (key ~ '^[a-f0-9]{64}$'),
 attempts integer NOT NULL CHECK (attempts >= 0),
 window_start timestamptz NOT NULL
);
--> statement-breakpoint
REVOKE ALL ON public.planora_phone_verification,public.planora_phone_webhook_dedup,
 public.planora_phone_proof_throttle FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.planora_phone_verification,
 public.planora_phone_webhook_dedup,public.planora_phone_proof_throttle TO planora_identity;
