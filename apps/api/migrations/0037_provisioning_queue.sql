-- Jobs are created in the same transaction as the company profile. They do not
-- activate tenants or imply that a plan, owner, invitation or delivery exists.
CREATE TABLE public.platform_provision_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','retry_wait','blocked','failed','completed')),
  blocked_reason text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  worker_id uuid,
  lease_token uuid,
  lease_expires_at timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id,company_id),
  FOREIGN KEY (tenant_id,company_id) REFERENCES public.company(tenant_id,id) ON DELETE CASCADE,
  CHECK ((state='running' AND worker_id IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
      OR (state<>'running' AND worker_id IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL)),
  CHECK ((state='blocked') = (blocked_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX platform_provision_job_queue_idx ON public.platform_provision_job (state,next_attempt_at,created_at);
--> statement-breakpoint
CREATE TABLE public.platform_provision_step (
  job_id uuid NOT NULL REFERENCES public.platform_provision_job(id) ON DELETE CASCADE,
  step text NOT NULL CHECK (step IN ('validate','owner','plan','activate')),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 4),
  state text NOT NULL CHECK (state IN ('waiting','completed','failed')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (job_id,step), UNIQUE (job_id,position)
);
--> statement-breakpoint
CREATE TABLE public.platform_provision_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.platform_provision_job(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('queued','claimed','retry_scheduled','blocked','failed')),
  worker_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON public.platform_provision_job,public.platform_provision_step,public.platform_provision_event FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.provision_enqueue_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tenant t WHERE t.id=NEW.tenant_id AND t.status='pending') THEN
    INSERT INTO public.platform_provision_job (tenant_id,company_id) VALUES (NEW.tenant_id,NEW.company_id)
      ON CONFLICT (tenant_id,company_id) DO NOTHING RETURNING id INTO job;
    IF job IS NOT NULL THEN
      INSERT INTO public.platform_provision_step (job_id,step,position,state) VALUES
        (job,'validate',1,'waiting'),(job,'owner',2,'waiting'),(job,'plan',3,'waiting'),(job,'activate',4,'waiting');
      INSERT INTO public.platform_provision_event (job_id,event) VALUES (job,'queued');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.provision_enqueue_profile() FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE TRIGGER provision_profile_insert AFTER INSERT ON public.company_profile FOR EACH ROW EXECUTE FUNCTION public.provision_enqueue_profile();
--> statement-breakpoint
INSERT INTO public.platform_provision_job (tenant_id,company_id)
  SELECT p.tenant_id,p.company_id FROM public.company_profile p JOIN public.tenant t ON t.id=p.tenant_id WHERE t.status='pending'
  ON CONFLICT (tenant_id,company_id) DO NOTHING;
--> statement-breakpoint
INSERT INTO public.platform_provision_step (job_id,step,position,state)
  SELECT j.id,s.step,s.position,'waiting' FROM public.platform_provision_job j CROSS JOIN (VALUES ('validate',1),('owner',2),('plan',3),('activate',4)) s(step,position)
  ON CONFLICT (job_id,step) DO NOTHING;
--> statement-breakpoint
INSERT INTO public.platform_provision_event (job_id,event)
  SELECT j.id,'queued' FROM public.platform_provision_job j WHERE NOT EXISTS (SELECT 1 FROM public.platform_provision_event e WHERE e.job_id=j.id);
--> statement-breakpoint
CREATE FUNCTION public.provision_worker_safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'planora_worker' OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles member WHERE pg_has_role(session_user,member.oid,'MEMBER') AND (
      member.rolname<>session_user OR member.rolsuper OR member.rolbypassrls OR member.rolcreatedb OR member.rolcreaterole OR member.rolreplication
      OR EXISTS (SELECT 1 FROM pg_catalog.pg_namespace ns WHERE left(ns.nspname,3)<>'pg_' AND ns.nspname<>'information_schema' AND has_schema_privilege(member.oid,ns.oid,'CREATE'))
      OR EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f')
          AND (has_table_privilege(member.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(member.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
    )
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND c.relkind='S' AND has_sequence_privilege(session_user,c.oid,'USAGE,SELECT,UPDATE')
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND p.prosecdef AND has_function_privilege(session_user,p.oid,'EXECUTE')
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_catalog.pg_roles grantee ON grantee.oid=a.grantee
      WHERE grantee.rolname=session_user AND a.privilege_type='EXECUTE'
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='pg_catalog' AND p.proname=ANY(ARRAY['pg_read_file','pg_read_binary_file','pg_ls_dir','pg_stat_file','pg_ls_logdir','pg_ls_waldir','pg_ls_tmpdir','pg_ls_logicalmapdir','pg_ls_logicalsnapdir','pg_ls_replslotdir','lo_import','lo_export','pg_reload_conf','pg_rotate_logfile'])
        AND has_function_privilege(session_user,p.oid,'EXECUTE')
  ) THEN RAISE EXCEPTION 'worker access denied' USING ERRCODE='42501'; END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.provision_worker_safe() FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.provision_claim(p_worker uuid)
RETURNS TABLE(job_id uuid,tenant_id uuid,company_id uuid,lease_token uuid,attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE claimed record;
BEGIN
  PERFORM public.provision_worker_safe();
  IF p_worker IS NULL THEN RAISE EXCEPTION 'worker access denied' USING ERRCODE='42501'; END IF;
  WITH expired AS (
    UPDATE public.platform_provision_job j SET state=CASE WHEN j.attempts>=5 THEN 'failed' ELSE 'retry_wait' END,
      next_attempt_at=clock_timestamp()+interval '1 second' * LEAST(300,power(2,j.attempts)::integer),
      last_error_code=CASE WHEN j.attempts>=5 THEN 'LEASE_EXHAUSTED' ELSE 'LEASE_EXPIRED' END,
      worker_id=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp()
      WHERE j.state='running' AND j.lease_expires_at<=clock_timestamp() RETURNING j.id,j.state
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
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.provision_claim(uuid) FROM PUBLIC,planora_runtime,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.provision_claim(uuid) TO planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.provision_validate(p_job uuid,p_lease uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job public.platform_provision_job%ROWTYPE; valid boolean;
BEGIN
  PERFORM public.provision_worker_safe();
  SELECT j.* INTO job FROM public.platform_provision_job j WHERE j.id=p_job AND j.state='running' AND j.lease_token=p_lease AND j.lease_expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker access denied' USING ERRCODE='42501'; END IF;
  SELECT t.status='pending' AND p.email<>'' AND EXISTS (SELECT 1 FROM public.platform_segment s WHERE s.ecosystem_id=p.ecosystem_id AND s.name=p.segment_name)
    INTO valid FROM public.tenant t JOIN public.company_profile p ON p.tenant_id=t.id
      WHERE t.id=job.tenant_id AND p.company_id=job.company_id FOR SHARE OF t,p NOWAIT;
  IF COALESCE(valid,false) THEN
    UPDATE public.platform_provision_step SET state='completed',updated_at=clock_timestamp() WHERE job_id=p_job AND step='validate';
    UPDATE public.platform_provision_job SET state='blocked',blocked_reason='OWNER_AND_PLAN_REQUIRED',worker_id=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=p_job;
    INSERT INTO public.platform_provision_event (job_id,event,worker_id) VALUES (p_job,'blocked',job.worker_id);
    RETURN 'blocked';
  END IF;
  UPDATE public.platform_provision_step SET state='failed',updated_at=clock_timestamp() WHERE job_id=p_job AND step='validate';
  UPDATE public.platform_provision_job SET state='failed',last_error_code='REGISTRATION_INVALID',worker_id=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=p_job;
  INSERT INTO public.platform_provision_event (job_id,event,worker_id) VALUES (p_job,'failed',job.worker_id);
  RETURN 'failed';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.provision_validate(uuid,uuid) FROM PUBLIC,planora_runtime,planora_control;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.provision_validate(uuid,uuid) TO planora_worker;
