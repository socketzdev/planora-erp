-- Planora AI Superadmin: controle de custo sem armazenar textos ou segredos.
CREATE TABLE public.platform_ai_usage (
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 128),
  window_kind text NOT NULL CHECK (window_kind IN ('10m','day')),
  window_start timestamptz NOT NULL,
  calls integer NOT NULL CHECK (calls BETWEEN 1 AND 500),
  PRIMARY KEY(actor,window_kind,window_start)
);
--> statement-breakpoint
REVOKE ALL ON public.platform_ai_usage FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.platform_ai_admit(
  p_actor text,p_session text,p_grant uuid,p_mfa uuid,p_roles text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  window_short timestamptz := to_timestamp(floor(extract(epoch FROM clock_timestamp())/600)*600);
  window_day timestamptz := date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_count integer;
  v_daily integer;
BEGIN
  IF session_user <> 'planora_control' THEN
    RAISE EXCEPTION 'AI control access denied' USING ERRCODE='42501';
  END IF;
  PERFORM public.check_platform_permission(p_actor,p_session,p_grant,p_mfa,p_roles,'platform.companies.read');
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'Invalid actor' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES('__platform__','day',window_day,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<500
    RETURNING calls INTO v_count;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'AI platform limit' USING ERRCODE='P7001';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES(p_actor,'day',window_day,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<40
    RETURNING calls INTO v_daily;
  IF v_daily IS NULL THEN
    RAISE EXCEPTION 'AI user day limit' USING ERRCODE='P7001';
  END IF;
  INSERT INTO public.platform_ai_usage(actor,window_kind,window_start,calls)
    VALUES(p_actor,'10m',window_short,1)
    ON CONFLICT (actor,window_kind,window_start) DO UPDATE
      SET calls=public.platform_ai_usage.calls+1 WHERE public.platform_ai_usage.calls<8
    RETURNING calls INTO v_count;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'AI user burst limit' USING ERRCODE='P7001';
  END IF;
  RETURN 40-v_daily;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_ai_admit(text,text,uuid,uuid,text)
  FROM PUBLIC,planora_runtime,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.platform_ai_admit(text,text,uuid,uuid,text)
  TO planora_control;
