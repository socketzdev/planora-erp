-- Despacho exclusivo por terminal para a fila imutável de comandas.
-- "sent_to_socket" NUNCA comprova impressão física. Conferência humana permanece obrigatória.
CREATE TABLE public.food_print_dispatch (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 job_id uuid NOT NULL,attempt_id uuid NOT NULL,terminal_id uuid NOT NULL,
 status text NOT NULL DEFAULT 'claimed' CHECK(status IN ('claimed','sent_to_socket','unknown')),
 claimed_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reported_at timestamptz,
 retry_count smallint NOT NULL DEFAULT 0 CHECK(retry_count BETWEEN 0 AND 20),
 PRIMARY KEY(tenant_id,company_id,branch_id,job_id),
 FOREIGN KEY(tenant_id,company_id,branch_id,job_id)
 REFERENCES public.food_print_job(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
 CHECK((reported_at IS NULL)=(status='claimed'))
);
--> statement-breakpoint
CREATE TABLE public.food_print_dispatch_event (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),job_id uuid NOT NULL,
 attempt_id uuid NOT NULL,terminal_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 event text NOT NULL CHECK(event IN ('claimed','sent_to_socket','unknown','manual_retry')),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=120 AND note !~ '[[:cntrl:]]'),
 at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 FOREIGN KEY(tenant_id,company_id,branch_id,job_id)
 REFERENCES public.food_print_job(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_print_dispatch_event_by_job ON public.food_print_dispatch_event
 (tenant_id,company_id,branch_id,job_id,at);
--> statement-breakpoint
ALTER TABLE public.food_print_dispatch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_print_dispatch FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_print_dispatch_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_print_dispatch_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_print_dispatch_migration ON public.food_print_dispatch FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_print_dispatch_event_migration ON public.food_print_dispatch_event FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_print_dispatch_read ON public.food_print_dispatch FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS
 (SELECT 1 FROM public.membership_branch_scope s WHERE s.tenant_id=food_print_dispatch.tenant_id
  AND s.company_id=food_print_dispatch.company_id AND s.branch_id=food_print_dispatch.branch_id
  AND s.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_print_dispatch_event_read ON public.food_print_dispatch_event FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS
 (SELECT 1 FROM public.membership_branch_scope s WHERE s.tenant_id=food_print_dispatch_event.tenant_id
  AND s.company_id=food_print_dispatch_event.company_id AND s.branch_id=food_print_dispatch_event.branch_id
  AND s.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_print_dispatch,public.food_print_dispatch_event
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_print_dispatch,public.food_print_dispatch_event TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_print_dispatch_claim(
 p_tenant uuid,p_company uuid,p_branch uuid,p_job uuid,p_attempt uuid,p_terminal uuid,
 p_retry boolean DEFAULT false,p_reason text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 job public.food_print_job%ROWTYPE;existing public.food_print_dispatch%ROWTYPE;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
  THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_attempt IS NULL OR p_terminal IS NULL OR p_retry IS NULL OR p_reason IS NULL
  OR length(p_reason)>120 OR p_reason~'[[:cntrl:]]'
  OR (p_retry AND length(btrim(p_reason))<8)
  THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO job FROM public.food_print_job WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND id=p_job FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF job.confirmed_at IS NOT NULL THEN RETURN jsonb_build_object('error','already_confirmed'); END IF;
 SELECT * INTO existing FROM public.food_print_dispatch WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND job_id=p_job FOR UPDATE;
 IF FOUND THEN
  IF existing.attempt_id=p_attempt AND existing.terminal_id=p_terminal
    THEN RETURN jsonb_build_object('state',existing.status,'replayed',true); END IF;
  IF NOT p_retry THEN RETURN jsonb_build_object('error','already_dispatched','state',existing.status); END IF;
  IF existing.retry_count>=20 THEN RETURN jsonb_build_object('error','retry_limit'); END IF;
  IF EXISTS(SELECT 1 FROM public.food_print_dispatch_event e WHERE e.tenant_id=p_tenant
      AND e.company_id=p_company AND e.branch_id=p_branch AND e.job_id=p_job
      AND e.attempt_id=p_attempt) THEN RETURN jsonb_build_object('error','attempt_conflict'); END IF;
  -- Novo ID somente por ação EXPLÍCITA após conferir o papel, nunca retry silencioso.
  UPDATE public.food_print_dispatch SET attempt_id=p_attempt,terminal_id=p_terminal,
    status='claimed',claimed_at=clock_timestamp(),reported_at=NULL,claimed_by=actor,
    retry_count=retry_count+1 WHERE tenant_id=p_tenant AND company_id=p_company
    AND branch_id=p_branch AND job_id=p_job;
  INSERT INTO public.food_print_dispatch_event(tenant_id,company_id,branch_id,
    job_id,attempt_id,terminal_id,actor,event,note)
  VALUES(p_tenant,p_company,p_branch,p_job,p_attempt,p_terminal,actor,'manual_retry',p_reason);
 ELSE
  IF p_retry THEN RETURN jsonb_build_object('error','not_dispatched'); END IF;
  INSERT INTO public.food_print_dispatch(tenant_id,company_id,branch_id,job_id,
    attempt_id,terminal_id,claimed_by)
  VALUES(p_tenant,p_company,p_branch,p_job,p_attempt,p_terminal,actor);
  INSERT INTO public.food_print_dispatch_event(tenant_id,company_id,branch_id,
    job_id,attempt_id,terminal_id,actor,event)
  VALUES(p_tenant,p_company,p_branch,p_job,p_attempt,p_terminal,actor,'claimed');
 END IF;
 RETURN jsonb_build_object('state','claimed','replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_dispatch_claim(uuid,uuid,uuid,uuid,uuid,uuid,boolean,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_dispatch_claim(uuid,uuid,uuid,uuid,uuid,uuid,boolean,text)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_print_dispatch_report(
 p_tenant uuid,p_company uuid,p_branch uuid,p_job uuid,p_attempt uuid,p_state text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE existing public.food_print_dispatch%ROWTYPE;
 actor text:=NULLIF(current_setting('planora.user_id',true),'');
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_state NOT IN ('sent_to_socket','unknown')
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO existing FROM public.food_print_dispatch
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND job_id=p_job FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF existing.attempt_id<>p_attempt THEN RETURN jsonb_build_object('error','attempt_conflict'); END IF;
 IF existing.status=p_state THEN RETURN jsonb_build_object('state',p_state,'replayed',true); END IF;
 IF existing.status<>'claimed' THEN RETURN jsonb_build_object('error','state_conflict'); END IF;
 UPDATE public.food_print_dispatch SET status=p_state,reported_at=clock_timestamp()
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND job_id=p_job;
 INSERT INTO public.food_print_dispatch_event(tenant_id,company_id,branch_id,
  job_id,attempt_id,terminal_id,actor,event)
 VALUES(p_tenant,p_company,p_branch,p_job,p_attempt,existing.terminal_id,actor,p_state);
 RETURN jsonb_build_object('state',p_state,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_dispatch_report(uuid,uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_dispatch_report(uuid,uuid,uuid,uuid,uuid,text)
 TO planora_runtime;
