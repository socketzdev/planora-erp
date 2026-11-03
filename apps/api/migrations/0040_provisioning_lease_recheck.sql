-- Check lease expiry after acquiring the row lock.
CREATE OR REPLACE FUNCTION public.provision_worker_safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
  ) THEN RAISE EXCEPTION 'worker role unsafe' USING ERRCODE='42501'; END IF;
END;
$$;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.provision_validate(p_job uuid,p_lease uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job public.platform_provision_job%ROWTYPE; valid boolean;
BEGIN
  PERFORM public.provision_worker_safe();
  SELECT j.* INTO job FROM public.platform_provision_job j WHERE j.id=p_job AND j.state='running' AND j.lease_token=p_lease FOR UPDATE;
  IF NOT FOUND OR job.lease_expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'worker access denied' USING ERRCODE='42501'; END IF;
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
