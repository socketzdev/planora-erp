CREATE TABLE public.planora_invitation_rate (
 key text PRIMARY KEY,
 count integer NOT NULL,
 window_start timestamptz NOT NULL
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.planora_invitation_rate TO planora_runtime;
