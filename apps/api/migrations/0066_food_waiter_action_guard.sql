-- Defesa em profundidade: proibir transições internas de KDS e cancelamento
-- para garçons até quando o papel de runtime chama a função SQL diretamente.
CREATE OR REPLACE FUNCTION public.food_advance_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid, p_action text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE; transitioned boolean := false;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  IF p_action NOT IN ('preparing', 'ready', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;
  -- Autorização de garçom também no PostgreSQL, não só no endpoint HTTP.
  -- Evita contornar o painel via conexão runtime ou privilégio de gestão legado.
  IF p_action IN ('preparing','ready','cancelled') AND EXISTS (
    SELECT 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company
      AND a.user_id=NULLIF(current_setting('planora.user_id',true),'')
      AND a.role='waiter'
    FOR SHARE NOWAIT
  ) THEN RETURN 'forbidden'; END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i, s;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF p_action = 'preparing' AND item.state = 'sent' THEN
    UPDATE public.food_session_item SET state = 'preparing' WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'ready' AND item.state IN ('sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'ready', ready_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'delivered' AND item.state IN ('sent', 'preparing', 'ready') THEN
    UPDATE public.food_session_item SET state = 'delivered', ready_at = COALESCE(ready_at,clock_timestamp()), delivered_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'cancelled' AND item.state IN ('draft', 'sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'cancelled', cancelled_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  END IF;
  IF NOT transitioned THEN RETURN 'invalid'; END IF;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''),
    CASE p_action WHEN 'preparing' THEN 'item_preparing' WHEN 'ready' THEN 'item_ready' WHEN 'delivered' THEN 'item_delivered' ELSE 'item_cancelled' END,
    jsonb_build_object('itemId', p_item));
  RETURN 'advanced';
END;
$$;
