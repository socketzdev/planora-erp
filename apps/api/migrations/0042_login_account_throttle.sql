CREATE TABLE public.auth_login_attempt_limit (
  subject_key text PRIMARY KEY CHECK (subject_key ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 11),
  window_started_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX auth_login_attempt_expiry_idx ON public.auth_login_attempt_limit (window_started_at);
--> statement-breakpoint
REVOKE ALL ON public.auth_login_attempt_limit FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.record_login_attempt(p_subject text)
RETURNS TABLE(is_allowed boolean,retry_seconds integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE total integer; started timestamptz;
BEGIN
  IF session_user<>'planora_runtime' OR p_subject IS NULL OR p_subject !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'login limit access denied' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.auth_login_attempt_limit AS current (subject_key,attempts,window_started_at)
    VALUES (p_subject,1,statement_timestamp())
    ON CONFLICT (subject_key) DO UPDATE SET
      attempts=CASE WHEN current.window_started_at<=statement_timestamp()-interval '15 minutes' THEN 1 ELSE LEAST(current.attempts+1,11) END,
      window_started_at=CASE WHEN current.window_started_at<=statement_timestamp()-interval '15 minutes' THEN statement_timestamp() ELSE current.window_started_at END
    RETURNING attempts,window_started_at INTO total,started;
  WITH expired AS (
    SELECT a.subject_key FROM public.auth_login_attempt_limit a
      WHERE a.window_started_at < statement_timestamp()-interval '1 hour'
      ORDER BY a.window_started_at FOR UPDATE SKIP LOCKED LIMIT 32
  ) DELETE FROM public.auth_login_attempt_limit a USING expired e WHERE a.subject_key=e.subject_key;
  RETURN QUERY SELECT total<=10,GREATEST(1,LEAST(900,ceil(extract(epoch FROM (started+interval '15 minutes'-clock_timestamp()))::numeric)::integer));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_login_attempt(text) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_login_attempt(text) TO planora_runtime;
