-- Planora Agent workflows v1: recurring, deterministic READ-ONLY monitors.
-- The model never runs in the worker and no workflow mutates Food business tables.
CREATE TABLE public.food_ai_workflow (
  tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK(kind IN ('low_stock','table_attention')),
  interval_minutes integer NOT NULL CHECK(interval_minutes IN (15,60,240,1440)),
  enabled boolean NOT NULL DEFAULT false,
  configured_by text NOT NULL CHECK(length(configured_by) BETWEEN 1 AND 128),
  next_run_at timestamptz,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id,branch_id,id),
  UNIQUE(tenant_id,company_id,branch_id,kind),
  FOREIGN KEY(tenant_id,company_id,branch_id)
    REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE,
  CHECK((enabled AND next_run_at IS NOT NULL) OR (NOT enabled AND next_run_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX food_ai_workflow_due_idx ON public.food_ai_workflow(next_run_at,id) WHERE enabled;
--> statement-breakpoint
CREATE TABLE public.food_ai_workflow_run (
  tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('low_stock','table_attention')),
  signal_count integer NOT NULL CHECK(signal_count BETWEEN 0 AND 1000000),
  evaluated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id,branch_id,id),
  FOREIGN KEY(tenant_id,company_id,branch_id,workflow_id)
    REFERENCES public.food_ai_workflow(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_ai_workflow_runs_recent ON public.food_ai_workflow_run(tenant_id,company_id,branch_id,evaluated_at DESC,id DESC);
--> statement-breakpoint
ALTER TABLE public.food_ai_workflow ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_ai_workflow FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_ai_workflow_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_ai_workflow_run FORCE ROW LEVEL SECURITY;
CREATE POLICY food_ai_workflow_maintenance ON public.food_ai_workflow
  FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_ai_workflow_run_maintenance ON public.food_ai_workflow_run
  FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY runtime_session_gate ON public.food_ai_workflow AS RESTRICTIVE
  FOR SELECT TO planora_runtime USING(public.planora_runtime_session_valid());
CREATE POLICY runtime_session_gate ON public.food_ai_workflow_run AS RESTRICTIVE
  FOR SELECT TO planora_runtime USING(public.planora_runtime_session_valid());
REVOKE ALL ON public.food_ai_workflow,public.food_ai_workflow_run
  FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
-- Only authorized active Food managers can configure recurring checks.
CREATE FUNCTION public.food_ai_workflow_manage(
 p_tenant uuid,p_company uuid,p_branch uuid,p_kind text,p_minutes integer,p_enabled boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 rec public.food_ai_workflow%ROWTYPE;
BEGIN
 IF session_user<>'planora_runtime' OR NOT public.planora_runtime_session_valid()
  OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
  OR actor IS NULL OR p_kind IS NULL OR p_kind NOT IN ('low_stock','table_attention')
  OR p_minutes IS NULL OR p_minutes NOT IN (15,60,240,1440) OR p_enabled IS NULL
  OR NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
  OR EXISTS(SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=p_tenant AND company_id=p_company
     AND user_id=actor AND role='waiter')
 THEN RAISE EXCEPTION 'workflow denied' USING ERRCODE='42501'; END IF;
 INSERT INTO public.food_ai_workflow(tenant_id,company_id,branch_id,kind,interval_minutes,enabled,configured_by,next_run_at)
 VALUES(p_tenant,p_company,p_branch,p_kind,p_minutes,p_enabled,actor,
   CASE WHEN p_enabled THEN clock_timestamp()+p_minutes*interval '1 minute' ELSE NULL END)
 ON CONFLICT(tenant_id,company_id,branch_id,kind) DO UPDATE
 SET interval_minutes=EXCLUDED.interval_minutes,enabled=EXCLUDED.enabled,
  configured_by=EXCLUDED.configured_by,updated_at=clock_timestamp(),
  next_run_at=CASE WHEN EXCLUDED.enabled
    THEN clock_timestamp()+EXCLUDED.interval_minutes*interval '1 minute' ELSE NULL END
 RETURNING * INTO rec;
 RETURN jsonb_build_object('id',rec.id,'kind',rec.kind,'intervalMinutes',rec.interval_minutes,
    'enabled',rec.enabled,'nextRunAt',rec.next_run_at,'lastRunAt',rec.last_run_at);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_ai_workflow_manage(uuid,uuid,uuid,text,integer,boolean)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_ai_workflow_manage(uuid,uuid,uuid,text,integer,boolean)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_ai_workflow_list(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;actor text:=NULLIF(current_setting('planora.user_id',true),'');
BEGIN
 IF session_user<>'planora_runtime' OR NOT public.planora_runtime_session_valid()
  OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
  OR actor IS NULL OR NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
  OR EXISTS(SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=p_tenant AND company_id=p_company
    AND user_id=actor AND role='waiter')
 THEN RAISE EXCEPTION 'workflow denied' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
  'workflows',COALESCE((
   SELECT jsonb_agg(jsonb_build_object('id',id,'kind',kind,'enabled',enabled,
    'intervalMinutes',interval_minutes,'nextRunAt',next_run_at,'lastRunAt',last_run_at)
    ORDER BY kind)
   FROM public.food_ai_workflow WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
  ),'[]'::jsonb),
  'runs',COALESCE((
   SELECT jsonb_agg(jsonb_build_object('id',id,'kind',kind,'count',signal_count,
    'evaluatedAt',evaluated_at) ORDER BY evaluated_at DESC,id DESC)
   FROM (SELECT id,kind,signal_count,evaluated_at FROM public.food_ai_workflow_run
     WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
     ORDER BY evaluated_at DESC,id DESC LIMIT 20) recent
  ),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_ai_workflow_list(uuid,uuid,uuid)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_ai_workflow_list(uuid,uuid,uuid) TO planora_runtime;
--> statement-breakpoint
-- Worker-owned lease: row locks, SKIP LOCKED and bounded batch make parallel workers safe.
-- No Gemini calls, no unrestricted SQL, no payments, no notifications to external recipients.
CREATE FUNCTION public.food_ai_workflow_tick(p_limit integer DEFAULT 12)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rec record;valid_actor boolean;found_count integer;processed integer:=0;
BEGIN
 IF session_user<>'planora_worker' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20
 THEN RAISE EXCEPTION 'workflow worker denied' USING ERRCODE='42501'; END IF;
 PERFORM public.provision_worker_safe();
 FOR rec IN
   SELECT tenant_id,company_id,branch_id,id,kind,interval_minutes,configured_by
   FROM public.food_ai_workflow
   WHERE enabled AND next_run_at<=clock_timestamp()
   ORDER BY next_run_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED
 LOOP
   SELECT EXISTS(
     SELECT 1 FROM public.tenant t
     JOIN public.company c ON c.tenant_id=t.id AND c.id=rec.company_id
     JOIN public.company_profile cp ON cp.tenant_id=c.tenant_id AND cp.company_id=c.id AND cp.ecosystem_id='food'
     JOIN public.branch b ON b.tenant_id=c.tenant_id AND b.company_id=c.id AND b.id=rec.branch_id
     JOIN public.tenant_membership m ON m.tenant_id=t.id AND m.user_id=rec.configured_by AND m.status='active'
     JOIN public.membership_company_scope cs ON cs.tenant_id=t.id AND cs.company_id=c.id AND cs.user_id=rec.configured_by
     JOIN public.membership_branch_scope bs ON bs.tenant_id=t.id AND bs.company_id=c.id AND bs.branch_id=b.id AND bs.user_id=rec.configured_by
     JOIN public.food_table_permission fp ON fp.tenant_id=t.id AND fp.company_id=c.id AND fp.branch_id=b.id
       AND fp.user_id=rec.configured_by AND fp.permission='manage'
     WHERE t.id=rec.tenant_id AND t.status='active'
       AND NOT EXISTS(SELECT 1 FROM public.food_staff_assignment s
          WHERE s.tenant_id=t.id AND s.company_id=c.id AND s.user_id=rec.configured_by AND s.role='waiter')
   ) INTO valid_actor;
   IF NOT valid_actor THEN
     UPDATE public.food_ai_workflow
       SET enabled=false,next_run_at=NULL,updated_at=clock_timestamp()
       WHERE tenant_id=rec.tenant_id AND company_id=rec.company_id
         AND branch_id=rec.branch_id AND id=rec.id;
   ELSE
     IF rec.kind='low_stock' THEN
       SELECT least(count(*)::integer,1000000) INTO found_count
       FROM public.food_stock_item
       WHERE tenant_id=rec.tenant_id AND company_id=rec.company_id AND branch_id=rec.branch_id
         AND quantity<=min_quantity;
     ELSIF rec.kind='table_attention' THEN
       SELECT least(count(*)::integer,1000000) INTO found_count
       FROM public.food_table
       WHERE tenant_id=rec.tenant_id AND company_id=rec.company_id AND branch_id=rec.branch_id
         AND status IN ('awaiting_bill','cleaning','blocked');
     ELSE RAISE EXCEPTION 'unknown workflow' USING ERRCODE='22023'; END IF;
     INSERT INTO public.food_ai_workflow_run(tenant_id,company_id,branch_id,workflow_id,kind,signal_count)
       VALUES(rec.tenant_id,rec.company_id,rec.branch_id,rec.id,rec.kind,found_count);
     UPDATE public.food_ai_workflow SET last_run_at=clock_timestamp(),
       next_run_at=clock_timestamp()+rec.interval_minutes*interval '1 minute'
     WHERE tenant_id=rec.tenant_id AND company_id=rec.company_id
       AND branch_id=rec.branch_id AND id=rec.id;
   END IF;
   processed:=processed+1;
 END LOOP;
 -- Bounded cleanup: 30 days minimum, 100 rows per invocation.
 WITH expired AS (
  SELECT tenant_id,company_id,branch_id,id FROM public.food_ai_workflow_run
  WHERE evaluated_at<clock_timestamp()-interval '30 days'
  ORDER BY evaluated_at,id LIMIT 100 FOR UPDATE SKIP LOCKED
 ) DELETE FROM public.food_ai_workflow_run e USING expired x
 WHERE e.tenant_id=x.tenant_id AND e.company_id=x.company_id
   AND e.branch_id=x.branch_id AND e.id=x.id;
 RETURN processed;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_ai_workflow_tick(integer)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control;
GRANT EXECUTE ON FUNCTION public.food_ai_workflow_tick(integer) TO planora_worker;
--> statement-breakpoint
-- Update worker allowlist, preserving existing limitations.
CREATE OR REPLACE FUNCTION public.provision_worker_safe() RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid,to_regprocedure('public.food_prune_branch_events(timestamptz,integer)')::oid,to_regprocedure('public.food_ai_workflow_tick(integer)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_catalog.pg_roles grantee ON grantee.oid=a.grantee
      WHERE grantee.rolname=session_user AND a.privilege_type='EXECUTE'
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid,to_regprocedure('public.food_prune_branch_events(timestamptz,integer)')::oid,to_regprocedure('public.food_ai_workflow_tick(integer)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='pg_catalog' AND p.proname=ANY(ARRAY['pg_read_file','pg_read_binary_file','pg_ls_dir','pg_stat_file','pg_ls_logdir','pg_ls_waldir','pg_ls_tmpdir','pg_ls_logicalmapdir','pg_ls_replslotdir','lo_import','lo_export','pg_reload_conf','pg_rotate_logfile'])
        AND has_function_privilege(session_user,p.oid,'EXECUTE')
  ) THEN RAISE EXCEPTION 'worker role unsafe' USING ERRCODE='42501'; END IF;
END;
$$;
--> statement-breakpoint
