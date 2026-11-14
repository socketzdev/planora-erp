-- SELECT ... FOR SHARE requires UPDATE privilege in PostgreSQL. Runtime must
-- never regain UPDATE on identity tables merely to take a validation lock.
-- The migration owner holds the row locks on behalf of the restricted caller.
CREATE FUNCTION public.planora_lock_identity_session(p_user text,p_session text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'planora_runtime' OR p_user IS NULL OR p_session IS NULL
 THEN RETURN false; END IF;
 PERFORM 1 FROM public."user" WHERE id=p_user FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.session
  WHERE id=p_session AND "userId"=p_user AND "expiresAt">clock_timestamp()
  FOR SHARE NOWAIT;
 RETURN FOUND;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.planora_lock_identity_session(text,text)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.planora_lock_identity_session(text,text) TO planora_runtime;
