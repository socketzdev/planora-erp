ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM planora_runtime;
--> statement-breakpoint
GRANT SELECT ON TABLE public.foundation_version TO planora_runtime;
