-- Chave durável para não aplicar novamente ajustes de estoque após retries.
ALTER TABLE public.food_stock_movement
  ADD COLUMN request_key uuid,
  ADD COLUMN quantity_after numeric(12,3) CHECK (quantity_after >= 0),
  ADD CONSTRAINT food_stock_movement_request_snapshot CHECK ((request_key IS NULL) = (quantity_after IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX food_stock_movement_request_unique
  ON public.food_stock_movement (tenant_id,company_id,branch_id,actor,request_key)
  WHERE request_key IS NOT NULL;
--> statement-breakpoint
DROP FUNCTION public.food_adjust_stock(uuid,uuid,uuid,uuid,numeric,text,text);
--> statement-breakpoint
CREATE FUNCTION public.food_adjust_stock(
  p_tenant uuid,p_company uuid,p_branch uuid,p_item uuid,p_delta numeric,p_reason text,p_note text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_actor text;
  v_item public.food_stock_item%ROWTYPE;
  v_existing public.food_stock_movement%ROWTYPE;
  v_quantity numeric;
  v_note text := COALESCE(p_note,'');
BEGIN
  IF p_key IS NULL OR p_delta IS NULL OR p_delta=0 OR p_delta::numeric(12,3)<>p_delta THEN
    RETURN jsonb_build_object('error','invalid_delta');
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('compra','consumo','perda','ajuste') THEN
    RETURN jsonb_build_object('error','invalid_reason');
  END IF;
  IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch) THEN
    RETURN jsonb_build_object('error','forbidden');
  END IF;
  v_actor := NULLIF(current_setting('planora.user_id',true),'');
  -- Transações no mesmo item aguardam este bloqueio e reaproveitam o movimento anterior.
  SELECT * INTO v_item FROM public.food_stock_item
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_item FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  SELECT * INTO v_existing FROM public.food_stock_movement
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND actor=v_actor AND request_key=p_key
    LIMIT 1;
  IF FOUND THEN
    IF v_existing.item_id<>p_item OR v_existing.delta<>p_delta OR v_existing.reason<>p_reason OR v_existing.note<>v_note THEN
      RETURN jsonb_build_object('error','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('id',v_item.id,'name',v_item.name,'unit',v_item.unit,
      'quantity',v_existing.quantity_after,'minQuantity',v_item.min_quantity,'replayed',true);
  END IF;
  v_quantity := v_item.quantity + p_delta;
  IF v_quantity<0 THEN RETURN jsonb_build_object('error','insufficient'); END IF;
  UPDATE public.food_stock_item SET quantity=v_quantity
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_item;
  INSERT INTO public.food_stock_movement (tenant_id,company_id,branch_id,item_id,delta,reason,note,actor,request_key,quantity_after)
    VALUES (p_tenant,p_company,p_branch,p_item,p_delta,p_reason,v_note,v_actor,p_key,v_quantity);
  RETURN jsonb_build_object('id',v_item.id,'name',v_item.name,'unit',v_item.unit,
    'quantity',v_quantity,'minQuantity',v_item.min_quantity,'replayed',false);
EXCEPTION WHEN unique_violation THEN
  -- Conflito simultâneo de chave com outro item: subtransação desfaz a escrita.
  RETURN jsonb_build_object('error','idempotency_conflict');
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_adjust_stock(uuid,uuid,uuid,uuid,numeric,text,text,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_adjust_stock(uuid,uuid,uuid,uuid,numeric,text,text,uuid) TO planora_runtime;
