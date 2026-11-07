-- Recover expired leases in small nonblocking batches.
CREATE OR REPLACE FUNCTION public.provision_claim(p_worker uuid)
RETURNS TABLE(job_id uuid,tenant_id uuid,company_id uuid,lease_token uuid,attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE claimed record;
BEGIN
  PERFORM public.provision_worker_safe();
  IF p_worker IS NULL THEN RAISE EXCEPTION 'worker access denied' USING ERRCODE='42501'; END IF;
  WITH expired_candidates AS (
    SELECT j.id FROM public.platform_provision_job j
      WHERE j.state='running' AND j.lease_expires_at<=clock_timestamp()
      ORDER BY j.lease_expires_at,j.id FOR UPDATE SKIP LOCKED LIMIT 50
  ), expired AS (
    UPDATE public.platform_provision_job j SET state=CASE WHEN j.attempts>=5 THEN 'failed' ELSE 'retry_wait' END,
      next_attempt_at=clock_timestamp()+interval '1 second' * LEAST(300,power(2,j.attempts)::integer),
      last_error_code=CASE WHEN j.attempts>=5 THEN 'LEASE_EXHAUSTED' ELSE 'LEASE_EXPIRED' END,
      worker_id=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp()
      FROM expired_candidates candidate WHERE j.id=candidate.id RETURNING j.id,j.state
  ) INSERT INTO public.platform_provision_event (job_id,event,worker_id)
    SELECT e.id,CASE WHEN e.state='failed' THEN 'failed' ELSE 'retry_scheduled' END,p_worker FROM expired e;
  WITH candidate AS (
    SELECT j.id FROM public.platform_provision_job j
      WHERE j.state IN ('queued','retry_wait') AND j.next_attempt_at<=clock_timestamp() AND j.attempts<5
      ORDER BY j.created_at,j.id FOR UPDATE SKIP LOCKED LIMIT 1
  ) UPDATE public.platform_provision_job j SET state='running',attempts=j.attempts+1,worker_id=p_worker,
      lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()+interval '30 seconds',last_error_code=NULL,updated_at=clock_timestamp()
    FROM candidate c WHERE j.id=c.id RETURNING j.id,j.tenant_id,j.company_id,j.lease_token,j.attempts INTO claimed;
  IF FOUND THEN
    INSERT INTO public.platform_provision_event (job_id,event,worker_id) VALUES (claimed.id,'claimed',p_worker);
    RETURN QUERY SELECT claimed.id,claimed.tenant_id,claimed.company_id,claimed.lease_token,claimed.attempts;
  END IF;
END;
$$;
