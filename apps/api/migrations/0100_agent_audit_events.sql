-- Planora Agent: immutable, tenant-scoped server audit. Never store prompts,
-- provider answers, credentials, customer data or approval bearer tokens.
CREATE TABLE public.food_agent_audit_event (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 operation_key uuid NOT NULL,
 actor text NOT NULL CHECK(length(actor) BETWEEN 1 AND 128),
 action text NOT NULL CHECK(action IN ('food.product.create','food.table.create','food.stock.create')),
 event text NOT NULL CHECK(event IN ('prepared','completed')),
 resource_id uuid,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,operation_key,event),
 FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE,
 CHECK((event='prepared' AND resource_id IS NULL) OR (event='completed' AND resource_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX food_agent_audit_recent ON public.food_agent_audit_event(tenant_id,company_id,branch_id,occurred_at DESC);
--> statement-breakpoint
ALTER TABLE public.food_agent_audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_agent_audit_event FORCE ROW LEVEL SECURITY;
CREATE POLICY food_agent_audit_maintenance ON public.food_agent_audit_event FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY runtime_session_gate ON public.food_agent_audit_event AS RESTRICTIVE FOR SELECT TO planora_runtime
 USING(public.planora_runtime_session_valid());
REVOKE ALL ON public.food_agent_audit_event FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.food_agent_audit_record(
 p_tenant uuid,p_company uuid,p_branch uuid,p_key uuid,p_action text,p_event text,p_resource uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_actor text:=NULLIF(current_setting('planora.user_id',true),'');
BEGIN
 IF session_user<>'planora_runtime' OR NOT public.planora_runtime_session_valid()
   OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
   OR v_actor IS NULL OR p_action NOT IN ('food.product.create','food.table.create','food.stock.create')
   OR p_event NOT IN ('prepared','completed')
   OR (p_event='prepared' AND p_resource IS NOT NULL)
   OR (p_event='completed' AND p_resource IS NULL)
 THEN RAISE EXCEPTION 'invalid agent audit' USING ERRCODE='42501'; END IF;
 IF p_action='food.product.create' THEN
   IF NOT public.food_lock_product_manage(p_tenant,p_company,p_branch)
   THEN RAISE EXCEPTION 'agent audit denied' USING ERRCODE='42501'; END IF;
 ELSE
   IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
   THEN RAISE EXCEPTION 'agent audit denied' USING ERRCODE='42501'; END IF;
 END IF;
 INSERT INTO public.food_agent_audit_event(tenant_id,company_id,branch_id,operation_key,actor,action,event,resource_id)
 VALUES(p_tenant,p_company,p_branch,p_key,v_actor,p_action,p_event,p_resource)
 ON CONFLICT(tenant_id,company_id,branch_id,operation_key,event) DO NOTHING;
 IF EXISTS(SELECT 1 FROM public.food_agent_audit_event
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
     AND operation_key=p_key AND (actor<>v_actor OR action<>p_action OR (event=p_event AND resource_id IS DISTINCT FROM p_resource)))
 THEN RAISE EXCEPTION 'agent audit conflict' USING ERRCODE='23505'; END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_agent_audit_record(uuid,uuid,uuid,uuid,text,text,uuid)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_agent_audit_record(uuid,uuid,uuid,uuid,text,text,uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_agent_audit_recent(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF session_user<>'planora_runtime' OR NOT public.planora_runtime_session_valid()
   OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
   OR NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
 THEN RAISE EXCEPTION 'agent history denied' USING ERRCODE='42501'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
     'key',operation_key,'action',action,'event',event,'occurredAt',occurred_at,
     'resourceId',resource_id,'own',actor=NULLIF(current_setting('planora.user_id',true),''))
     ORDER BY occurred_at DESC),'[]'::jsonb)
 INTO result FROM (
   SELECT operation_key,action,event,occurred_at,resource_id,actor
   FROM public.food_agent_audit_event
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
   ORDER BY occurred_at DESC LIMIT 30
 ) records;
 RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_agent_audit_recent(uuid,uuid,uuid)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_agent_audit_recent(uuid,uuid,uuid) TO planora_runtime;
