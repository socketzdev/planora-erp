CREATE TABLE public.platform_administrator (
  user_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
GRANT SELECT ON public.platform_administrator TO planora_runtime;
