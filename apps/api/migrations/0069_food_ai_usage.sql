-- Planora AI: limites duráveis compartilhados entre instâncias e escopos Food.
-- Não armazenar mensagens, prompt, respostas, chaves ou PII neste ledger.
CREATE TABLE public.food_ai_usage (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 128),
  window_kind text NOT NULL CHECK (window_kind IN ('10m','day')),
  window_start timestamptz NOT NULL,
  calls integer NOT NULL CHECK (calls BETWEEN 1 AND 500),
  PRIMARY KEY (tenant_id,company_id,actor,window_kind,window_start),
  FOREIGN KEY (tenant_id,company_id) REFERENCES public.company(tenant_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_ai_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_ai_usage FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_ai_usage_maintenance ON public.food_ai_usage
  FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
REVOKE ALL ON public.food_ai_usage FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
-- Política de admissão transacional: 8/10min por pessoa, 40/dia por
-- pessoa e 500/dia por empresa. Sem bypass via múltiplos servidores.
CREATE FUNCTION public.food_ai_admit(
  p_tenant uuid,p_company uuid,p_branch uuid
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_actor text := NULLIF(current_setting('planora.user_id',true),'');
  now_time timestamptz := clock_timestamp();
  short_window timestamptz;
  day_window timestamptz;
  usage_count integer;
  daily_count integer;
BEGIN
  IF session_user <> 'planora_runtime' OR v_actor IS NULL
    OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
    OR NOT public.food_session_lock(p_tenant,p_company,p_branch) THEN
      RAISE EXCEPTION 'AI permission denied' USING ERRCODE='42501';
  END IF;
  short_window := to_timestamp(floor(extract(epoch FROM now_time)/600)*600);
  day_window := date_trunc('day',now_time AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';

  INSERT INTO public.food_ai_usage(tenant_id,company_id,actor,window_kind,window_start,calls)
    VALUES (p_tenant,p_company,'__company__','day',day_window,1)
  ON CONFLICT (tenant_id,company_id,actor,window_kind,window_start)
    DO UPDATE SET calls=public.food_ai_usage.calls+1
    WHERE public.food_ai_usage.calls < 500
  RETURNING calls INTO usage_count;
  IF usage_count IS NULL THEN
    RAISE EXCEPTION 'AI company daily quota reached' USING ERRCODE='P7001';
  END IF;

  INSERT INTO public.food_ai_usage(tenant_id,company_id,actor,window_kind,window_start,calls)
    VALUES (p_tenant,p_company,v_actor,'day',day_window,1)
  ON CONFLICT (tenant_id,company_id,actor,window_kind,window_start)
    DO UPDATE SET calls=public.food_ai_usage.calls+1
    WHERE public.food_ai_usage.calls < 40
  RETURNING calls INTO daily_count;
  IF daily_count IS NULL THEN
    RAISE EXCEPTION 'AI user daily quota reached' USING ERRCODE='P7001';
  END IF;

  INSERT INTO public.food_ai_usage(tenant_id,company_id,actor,window_kind,window_start,calls)
    VALUES (p_tenant,p_company,v_actor,'10m',short_window,1)
  ON CONFLICT (tenant_id,company_id,actor,window_kind,window_start)
    DO UPDATE SET calls=public.food_ai_usage.calls+1
    WHERE public.food_ai_usage.calls < 8
  RETURNING calls INTO usage_count;
  IF usage_count IS NULL THEN
    RAISE EXCEPTION 'AI user short quota reached' USING ERRCODE='P7001';
  END IF;
  RETURN 40-daily_count;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_ai_admit(uuid,uuid,uuid)
  FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_ai_admit(uuid,uuid,uuid) TO planora_runtime;
