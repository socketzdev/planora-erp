-- Planora Agent governance: actions are immutable, auditable and tenant-scoped.
-- A workflow is an optional, notification-only stock threshold crossing.
CREATE TABLE public.food_agent_action_audit (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  user_id text NOT NULL CHECK(length(user_id) BETWEEN 1 AND 128),
  request_key uuid NOT NULL,
  action text NOT NULL CHECK(action IN ('food.product.create','food.stock.create','food.table.create')),
  resource_id uuid NOT NULL,
  resource_name text NOT NULL CHECK(length(resource_name) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id,branch_id,user_id,request_key),
  FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_agent_audit_branch_recent
  ON public.food_agent_action_audit(tenant_id,company_id,branch_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE public.food_agent_workflow_rule (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'stock_low' CHECK(kind='stock_low'),
  enabled boolean NOT NULL DEFAULT false,
  updated_by text NOT NULL CHECK(length(updated_by) BETWEEN 1 AND 128),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id,branch_id,kind),
  FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.food_agent_workflow_alert (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'stock_low' CHECK(kind='stock_low'),
  item_id uuid NOT NULL,
  item_name text NOT NULL CHECK(length(item_name) BETWEEN 1 AND 100),
  quantity numeric(12,3) NOT NULL,
  min_quantity numeric(12,3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,company_id,branch_id,id),
  FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_agent_workflow_alert_recent
  ON public.food_agent_workflow_alert(tenant_id,company_id,branch_id,created_at DESC);
--> statement-breakpoint
ALTER TABLE public.food_agent_action_audit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_agent_action_audit FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_agent_workflow_rule ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_agent_workflow_rule FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_agent_workflow_alert ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_agent_workflow_alert FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_agent_audit_maintenance ON public.food_agent_action_audit FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_agent_rule_maintenance ON public.food_agent_workflow_rule FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_agent_alert_maintenance ON public.food_agent_workflow_alert FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_agent_audit_read ON public.food_agent_action_audit FOR SELECT TO planora_runtime
  USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS(
    SELECT 1 FROM public.food_table_permission p
    WHERE p.tenant_id=food_agent_action_audit.tenant_id AND p.company_id=food_agent_action_audit.company_id
      AND p.branch_id=food_agent_action_audit.branch_id AND p.user_id=NULLIF(current_setting('planora.user_id',true),'')
      AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_agent_audit_insert ON public.food_agent_action_audit FOR INSERT TO planora_runtime
  WITH CHECK(user_id=NULLIF(current_setting('planora.user_id',true),'')
    AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS(SELECT 1 FROM public.food_table_permission p
      WHERE p.tenant_id=food_agent_action_audit.tenant_id AND p.company_id=food_agent_action_audit.company_id
        AND p.branch_id=food_agent_action_audit.branch_id AND p.user_id=food_agent_action_audit.user_id
        AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_agent_rule_read ON public.food_agent_workflow_rule FOR SELECT TO planora_runtime
  USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS(
    SELECT 1 FROM public.food_table_permission p
    WHERE p.tenant_id=food_agent_workflow_rule.tenant_id AND p.company_id=food_agent_workflow_rule.company_id
      AND p.branch_id=food_agent_workflow_rule.branch_id AND p.user_id=NULLIF(current_setting('planora.user_id',true),'')
      AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_agent_rule_insert ON public.food_agent_workflow_rule FOR INSERT TO planora_runtime
  WITH CHECK(updated_by=NULLIF(current_setting('planora.user_id',true),'')
    AND public.food_company_enabled(tenant_id,company_id)
    AND EXISTS(SELECT 1 FROM public.food_table_permission p
      WHERE p.tenant_id=food_agent_workflow_rule.tenant_id AND p.company_id=food_agent_workflow_rule.company_id
        AND p.branch_id=food_agent_workflow_rule.branch_id AND p.user_id=food_agent_workflow_rule.updated_by
        AND p.permission='manage'));
--> statement-breakpoint
CREATE POLICY food_agent_rule_update ON public.food_agent_workflow_rule FOR UPDATE TO planora_runtime
  USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS(
    SELECT 1 FROM public.food_table_permission p
    WHERE p.tenant_id=food_agent_workflow_rule.tenant_id AND p.company_id=food_agent_workflow_rule.company_id
      AND p.branch_id=food_agent_workflow_rule.branch_id AND p.user_id=NULLIF(current_setting('planora.user_id',true),'')
      AND p.permission='manage'))
  WITH CHECK(updated_by=NULLIF(current_setting('planora.user_id',true),'')
    AND public.food_company_enabled(tenant_id,company_id));
--> statement-breakpoint
CREATE POLICY food_agent_alert_read ON public.food_agent_workflow_alert FOR SELECT TO planora_runtime
  USING(public.food_company_enabled(tenant_id,company_id) AND EXISTS(
    SELECT 1 FROM public.food_table_permission p
    WHERE p.tenant_id=food_agent_workflow_alert.tenant_id AND p.company_id=food_agent_workflow_alert.company_id
      AND p.branch_id=food_agent_workflow_alert.branch_id AND p.user_id=NULLIF(current_setting('planora.user_id',true),'')
      AND p.permission='manage'));
--> statement-breakpoint
REVOKE ALL ON public.food_agent_action_audit,public.food_agent_workflow_rule,
  public.food_agent_workflow_alert FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT,INSERT ON public.food_agent_action_audit TO planora_runtime;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON public.food_agent_workflow_rule TO planora_runtime;
--> statement-breakpoint
GRANT SELECT ON public.food_agent_workflow_alert TO planora_runtime;
--> statement-breakpoint
-- Trigger code executes as the migration role and writes only an alert.
-- It never contacts the Gemini provider, creates an order, sends a message,
-- changes inventory or performs any financial operation.
CREATE FUNCTION public.food_agent_stock_low_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user<>'planora_runtime' OR NULLIF(current_setting('planora.user_id',true),'') IS NULL
    OR NEW.tenant_id::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'') THEN RETURN NEW; END IF;
  IF NEW.quantity>NEW.min_quantity THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.quantity<=OLD.min_quantity THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.food_agent_workflow_rule r
      WHERE r.tenant_id=NEW.tenant_id AND r.company_id=NEW.company_id AND r.branch_id=NEW.branch_id
      AND r.kind='stock_low' AND r.enabled) THEN
    INSERT INTO public.food_agent_workflow_alert(tenant_id,company_id,branch_id,kind,item_id,item_name,quantity,min_quantity)
      VALUES(NEW.tenant_id,NEW.company_id,NEW.branch_id,'stock_low',NEW.id,NEW.name,NEW.quantity,NEW.min_quantity);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_agent_stock_low_alert() FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE TRIGGER food_agent_stock_crossing AFTER INSERT OR UPDATE OF quantity,min_quantity
  ON public.food_stock_item FOR EACH ROW EXECUTE FUNCTION public.food_agent_stock_low_alert();
