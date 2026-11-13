-- Comandas duráveis: cada envio cria uma via imutável, sem KDS.
-- Impressão via navegador não fornece confirmação física; o operador confere.
CREATE TABLE public.food_print_job (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  table_id uuid NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND jsonb_typeof(payload->'items') = 'array'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
  confirmed_at timestamptz,
  confirmed_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
  PRIMARY KEY (tenant_id, company_id, branch_id, id),
  FOREIGN KEY (tenant_id, company_id, branch_id, session_id)
    REFERENCES public.food_table_session(tenant_id, company_id, branch_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, company_id, branch_id, table_id)
    REFERENCES public.food_table(tenant_id, company_id, branch_id, id) ON DELETE CASCADE,
  CHECK ((confirmed_at IS NULL) = (confirmed_by IS NULL))
);
--> statement-breakpoint
CREATE INDEX food_print_job_pending_idx
  ON public.food_print_job (tenant_id, company_id, branch_id, created_at, id)
  WHERE confirmed_at IS NULL;
--> statement-breakpoint
ALTER TABLE public.food_print_job ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_print_job FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_print_job_maintenance ON public.food_print_job
  FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_print_job_read ON public.food_print_job
  FOR SELECT TO planora_runtime USING (
    public.food_company_enabled(tenant_id, company_id)
    AND EXISTS (
      SELECT 1 FROM public.membership_branch_scope s
      WHERE s.tenant_id=food_print_job.tenant_id
        AND s.company_id=food_print_job.company_id
        AND s.branch_id=food_print_job.branch_id
        AND s.user_id=NULLIF(current_setting('planora.user_id',true),'')
    )
  );
--> statement-breakpoint
REVOKE ALL ON public.food_print_job FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_print_job TO planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_send_session_items(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  session_row public.food_table_session%ROWTYPE;
  sent_count integer := 0;
  snapshot_items jsonb := '[]'::jsonb;
  print_job_id uuid;
  table_name text;
  table_area text;
  actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF NOT public.food_session_lock(p_tenant,p_company,p_branch)
    THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND id=p_session AND table_id=p_table FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF session_row.state <> 'open'
    THEN RETURN jsonb_build_object('error','session_closed','state',session_row.state); END IF;

  -- Alteração de estado e snapshot são atômicos, no mesmo commit.
  -- A sessão está bloqueada: outras confirmações desta mesa aguardam.
  WITH changed AS (
    UPDATE public.food_session_item SET state='sent',sent_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND session_id=p_session AND state='draft'
    RETURNING id,name,quantity,notes
  )
  SELECT count(*)::integer,
    COALESCE(jsonb_agg(jsonb_build_object('id',id,'name',name,'quantity',quantity,'notes',notes)
      ORDER BY id),'[]'::jsonb)
    INTO sent_count,snapshot_items FROM changed;

  IF sent_count > 0 THEN
    SELECT t.name,t.area INTO table_name,table_area FROM public.food_table t
      WHERE t.tenant_id=p_tenant AND t.company_id=p_company AND t.branch_id=p_branch
        AND t.id=p_table;
    INSERT INTO public.food_print_job (
      tenant_id,company_id,branch_id,session_id,table_id,payload,created_by
    ) VALUES (
      p_tenant,p_company,p_branch,p_session,p_table,
      jsonb_build_object('sessionId',p_session,'tableId',p_table,'tableName',table_name,
        'tableArea',table_area,'openedBy',session_row.opened_by,'items',snapshot_items),
      actor
    ) RETURNING id INTO print_job_id;
    PERFORM public.food_session_insert_event(p_tenant,p_company,p_branch,p_session,
      actor,'items_sent',jsonb_build_object('sent',sent_count,'printJobId',print_job_id));
  ELSE
    -- Resposta HTTP perdida: repetir /send recupera uma comanda pendente,
    -- mas nunca cria outra via nem altera itens enviados anteriormente.
    SELECT j.id INTO print_job_id FROM public.food_print_job j
      WHERE j.tenant_id=p_tenant AND j.company_id=p_company AND j.branch_id=p_branch
        AND j.session_id=p_session AND j.confirmed_at IS NULL
      ORDER BY j.created_at DESC,j.id DESC LIMIT 1;
  END IF;
  RETURN jsonb_build_object('sent',sent_count,'printJobId',print_job_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_send_session_items(uuid,uuid,uuid,uuid,uuid)
  FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_send_session_items(uuid,uuid,uuid,uuid,uuid)
  TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_confirm_print_job(
  p_tenant uuid,p_company uuid,p_branch uuid,p_job uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  item public.food_print_job%ROWTYPE;
  actor text := NULLIF(current_setting('planora.user_id',true),'');
BEGIN
  IF NOT public.food_session_lock(p_tenant,p_company,p_branch)
    THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  SELECT * INTO item FROM public.food_print_job
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND id=p_job FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF item.confirmed_at IS NOT NULL
    THEN RETURN jsonb_build_object('state','confirmed','replayed',true); END IF;
  UPDATE public.food_print_job SET confirmed_at=clock_timestamp(),confirmed_by=actor
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_job;
  RETURN jsonb_build_object('state','confirmed','replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_confirm_print_job(uuid,uuid,uuid,uuid)
  FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_confirm_print_job(uuid,uuid,uuid,uuid)
  TO planora_runtime;
