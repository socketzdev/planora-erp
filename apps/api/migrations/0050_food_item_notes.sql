-- Permite editar a observação do item além da quantidade, somente em itens de rascunho.
DROP FUNCTION public.food_update_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer);
--> statement-breakpoint
CREATE FUNCTION public.food_update_session_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid,
  p_quantity integer, p_notes text DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  IF p_quantity IS NULL AND p_notes IS NULL THEN RAISE EXCEPTION 'missing fields' USING ERRCODE = '22023'; END IF;
  IF p_quantity IS NOT NULL AND (p_quantity < 1 OR p_quantity > 99) THEN RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023'; END IF;
  IF p_notes IS NOT NULL AND (length(p_notes) > 200 OR p_notes ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'invalid notes' USING ERRCODE = '22023';
  END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF item.state <> 'draft' THEN RETURN 'not_draft'; END IF;
  UPDATE public.food_session_item
    SET quantity = COALESCE(p_quantity, quantity),
        notes = COALESCE(p_notes, notes)
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''), 'item_updated', jsonb_build_object('itemId', p_item, 'quantity', p_quantity, 'notes', CASE WHEN p_notes IS NULL THEN NULL ELSE 'atualizada' END));
  RETURN 'updated';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_update_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer, text) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_update_session_item(uuid, uuid, uuid, uuid, uuid, uuid, integer, text) TO planora_runtime;
