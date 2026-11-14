-- Emergency recovery is deliberately NOT exposed via HTTP or the API's SQL roles.
-- DBA must pre-provision two independent logins, held by two different people.
-- An independent human identity check is an operational precondition, not a SQL claim.
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='planora_recovery_a')
    OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='planora_recovery_b') THEN
  RAISE EXCEPTION 'Two distinct offline recovery roles must be provisioned first';
 END IF;
END;
$$;
--> statement-breakpoint
CREATE TABLE public.platform_mfa_recovery_request(
 id uuid PRIMARY KEY,
 target_user_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
 request_expires_at timestamptz NOT NULL,
 first_approver text NOT NULL,
 second_approver text,
 state text NOT NULL CHECK(state IN ('pending','completed','cancelled')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 revoked_sessions integer,
 CHECK ((state='pending' AND second_approver IS NULL AND finished_at IS NULL)
   OR (state='completed' AND second_approver IS NOT NULL AND second_approver<>first_approver AND finished_at IS NOT NULL AND revoked_sessions IS NOT NULL)
   OR (state='cancelled' AND finished_at IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE public.platform_mfa_recovery_event(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES public.platform_mfa_recovery_request(id) ON DELETE RESTRICT,
 actor_role text NOT NULL,
 event text NOT NULL CHECK(event IN ('first_approval','second_approval','cancelled')),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.platform_mfa_recovery_request,public.platform_mfa_recovery_event
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker,planora_recovery_a,planora_recovery_b;
--> statement-breakpoint
CREATE FUNCTION public.platform_mfa_recovery_approve(
 p_case uuid,p_target text,p_evidence_sha256 text,p_expires timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE recovery public.platform_mfa_recovery_request%ROWTYPE;
  is_admin boolean; removed integer;
BEGIN
 IF session_user NOT IN ('planora_recovery_a','planora_recovery_b')
    OR p_case IS NULL OR p_target IS NULL OR p_target !~ '^[A-Za-z0-9_-]{1,128}$'
    OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}$'
    OR p_expires IS NULL OR p_expires <= clock_timestamp()
    OR p_expires > clock_timestamp()+interval '20 minutes' THEN
   RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 -- Retry of a completed incident is safe and does not re-enable any factor.
 SELECT * INTO recovery FROM public.platform_mfa_recovery_request WHERE id=p_case FOR UPDATE NOWAIT;
 IF FOUND THEN
  IF recovery.target_user_id IS DISTINCT FROM p_target
     OR recovery.evidence_sha256 IS DISTINCT FROM p_evidence_sha256
     OR recovery.request_expires_at IS DISTINCT FROM p_expires THEN
    RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
  END IF;
  IF recovery.state='completed' THEN RETURN 'already_completed'; END IF;
  IF recovery.state='cancelled' THEN RAISE EXCEPTION 'recovery cancelled' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT EXISTS(
   SELECT 1 FROM public.platform_administrator a JOIN public."user" u ON u.id=a.user_id
   JOIN public."twoFactor" f ON f."userId"=u.id
   WHERE u.id=p_target AND a.enabled AND u."twoFactorEnabled" AND f.verified
 ) INTO is_admin;
 IF NOT is_admin THEN RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501'; END IF;
 -- Concurrent calls for the same incident serialize on the primary key.
 INSERT INTO public.platform_mfa_recovery_request
   (id,target_user_id,evidence_sha256,request_expires_at,first_approver,state)
   VALUES(p_case,p_target,p_evidence_sha256,p_expires,session_user,'pending')
   ON CONFLICT DO NOTHING;
 SELECT * INTO recovery FROM public.platform_mfa_recovery_request WHERE id=p_case FOR UPDATE NOWAIT;
 IF recovery.target_user_id IS DISTINCT FROM p_target
    OR recovery.evidence_sha256 IS DISTINCT FROM p_evidence_sha256
    OR recovery.request_expires_at IS DISTINCT FROM p_expires THEN
   RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 IF recovery.state='cancelled' THEN
   RAISE EXCEPTION 'recovery cancelled' USING ERRCODE='42501';
 END IF;
 IF recovery.state='completed' THEN RETURN 'already_completed'; END IF;
 IF recovery.request_expires_at <= clock_timestamp() THEN
   RAISE EXCEPTION 'recovery expired' USING ERRCODE='42501';
 END IF;
 IF recovery.first_approver=session_user THEN
   IF NOT EXISTS(
      SELECT 1 FROM public.platform_mfa_recovery_event
       WHERE request_id=p_case AND event='first_approval'
   ) THEN
     INSERT INTO public.platform_mfa_recovery_event(request_id,actor_role,event)
       VALUES(p_case,session_user,'first_approval');
   END IF;
   RETURN 'pending_second_approver';
 END IF;
 -- Both human custodians must use distinct, unrelated PostgreSQL logins.
 PERFORM 1 FROM public.platform_administrator a JOIN public."user" u ON u.id=a.user_id
   WHERE u.id=p_target AND a.enabled AND u."twoFactorEnabled"
     AND EXISTS(SELECT 1 FROM public."twoFactor" f WHERE f."userId"=u.id AND f.verified)
   FOR UPDATE OF a,u NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501'; END IF;
 DELETE FROM public.session WHERE "userId"=p_target;
 GET DIAGNOSTICS removed=ROW_COUNT;
 DELETE FROM public."twoFactor" WHERE "userId"=p_target;
 IF NOT FOUND THEN RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501'; END IF;
 UPDATE public."user" SET "twoFactorEnabled"=false WHERE id=p_target;
 UPDATE public.platform_mfa_recovery_request
   SET second_approver=session_user,state='completed',finished_at=clock_timestamp(),
       revoked_sessions=removed WHERE id=p_case;
 INSERT INTO public.platform_mfa_recovery_event(request_id,actor_role,event)
   VALUES(p_case,session_user,'second_approval');
 RETURN 'completed';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_mfa_recovery_approve(uuid,text,text,timestamptz)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.platform_mfa_recovery_approve(uuid,text,text,timestamptz)
 TO planora_recovery_a,planora_recovery_b;
--> statement-breakpoint
CREATE FUNCTION public.platform_mfa_recovery_cancel(p_case uuid,p_target text,p_evidence_sha256 text,p_expires timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.platform_mfa_recovery_request%ROWTYPE;
BEGIN
 IF session_user NOT IN ('planora_recovery_a','planora_recovery_b')
   OR p_case IS NULL OR p_target IS NULL OR p_evidence_sha256 IS NULL OR p_expires IS NULL
   OR p_target !~ '^[A-Za-z0-9_-]{1,128}$'
   OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
   RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM public.platform_mfa_recovery_request WHERE id=p_case FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 IF r.target_user_id IS DISTINCT FROM p_target OR r.evidence_sha256 IS DISTINCT FROM p_evidence_sha256
    OR r.request_expires_at IS DISTINCT FROM p_expires THEN
    RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 IF r.state='completed' THEN RETURN 'already_completed'; END IF;
 IF r.state='cancelled' THEN RETURN 'cancelled'; END IF;
 UPDATE public.platform_mfa_recovery_request SET state='cancelled',finished_at=clock_timestamp() WHERE id=p_case;
 INSERT INTO public.platform_mfa_recovery_event(request_id,actor_role,event)
 VALUES(p_case,session_user,'cancelled');
 RETURN 'cancelled';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 TO planora_recovery_a,planora_recovery_b;
 OR p_evidence_sha256 !~ '^[0-9a-f]{64}
   RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM public.platform_mfa_recovery_request WHERE id=p_case FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 IF r.state='completed' THEN RETURN 'already_completed'; END IF;
 IF r.state='cancelled' THEN RETURN 'cancelled'; END IF;
 UPDATE public.platform_mfa_recovery_request SET state='cancelled',finished_at=clock_timestamp() WHERE id=p_case;
 INSERT INTO public.platform_mfa_recovery_event(request_id,actor_role,event)
 VALUES(p_case,session_user,'cancelled');
 RETURN 'cancelled';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 TO planora_recovery_a,planora_recovery_b;
 THEN
   RAISE EXCEPTION 'recovery denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO r FROM public.platform_mfa_recovery_request WHERE id=p_case FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 IF r.state='completed' THEN RETURN 'already_completed'; END IF;
 IF r.state='cancelled' THEN RETURN 'cancelled'; END IF;
 UPDATE public.platform_mfa_recovery_request SET state='cancelled',finished_at=clock_timestamp() WHERE id=p_case;
 INSERT INTO public.platform_mfa_recovery_event(request_id,actor_role,event)
 VALUES(p_case,session_user,'cancelled');
 RETURN 'cancelled';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.platform_mfa_recovery_cancel(uuid,text,text,timestamptz)
 TO planora_recovery_a,planora_recovery_b;
