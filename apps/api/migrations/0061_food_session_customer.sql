-- Vincula cliente existente à comanda, isolado por empresa e unidade.
ALTER TABLE public.food_table_session ADD COLUMN customer_id uuid;
--> statement-breakpoint
ALTER TABLE public.food_table_session ADD CONSTRAINT food_session_customer_fk
  FOREIGN KEY (tenant_id,company_id,branch_id,customer_id)
  REFERENCES public.food_customer(tenant_id,company_id,branch_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE public.food_session_event DROP CONSTRAINT food_session_event_event_check;
--> statement-breakpoint
ALTER TABLE public.food_session_event ADD CONSTRAINT food_session_event_event_check CHECK
  (event IN ('opened','item_added','item_updated','item_removed','items_sent','item_preparing',
   'item_ready','item_delivered','item_cancelled','bill_requested','transfer','session_closed',
   'fee_waived','fee_restored','customer_linked','customer_unlinked'));
--> statement-breakpoint
CREATE FUNCTION public.food_link_session_customer(
  p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,p_customer uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id',true),'');
  session_row public.food_table_session%ROWTYPE;
  customer_name text;
BEGIN
  IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch) THEN
    RETURN jsonb_build_object('error','forbidden');
  END IF;
  SELECT * INTO session_row FROM public.food_table_session
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_session AND table_id=p_table
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF session_row.state='closed' THEN RETURN jsonb_build_object('error','session_closed'); END IF;
  IF p_customer IS NOT NULL THEN
    SELECT name INTO customer_name FROM public.food_customer
      WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_customer FOR SHARE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error','customer_not_found'); END IF;
  END IF;
  IF session_row.customer_id IS NOT DISTINCT FROM p_customer THEN
    RETURN jsonb_build_object('customerId',p_customer,'customerName',customer_name,'changed',false);
  END IF;
  UPDATE public.food_table_session SET customer_id=p_customer
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_session;
  PERFORM public.food_session_insert_event(p_tenant,p_company,p_branch,p_session,actor,
    CASE WHEN p_customer IS NULL THEN 'customer_unlinked' ELSE 'customer_linked' END,
    jsonb_build_object('customerId',p_customer));
  RETURN jsonb_build_object('customerId',p_customer,'customerName',customer_name,'changed',true);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_link_session_customer(uuid,uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_link_session_customer(uuid,uuid,uuid,uuid,uuid,uuid) TO planora_runtime;
