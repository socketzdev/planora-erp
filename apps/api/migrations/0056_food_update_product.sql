-- Edição de produto pelo runtime: o runtime não tem UPDATE direto em
-- food_product. A função reusa a mesma trava de permissão do cadastro e
-- devolve o produto atualizado (ou um erro conhecido pela API).
CREATE FUNCTION public.food_update_product(
  p_tenant uuid, p_company uuid, p_branch uuid, p_product uuid,
  p_name text, p_description text, p_category text, p_price integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE updated public.food_product%ROWTYPE;
BEGIN
  IF NOT public.food_lock_product_manage(p_tenant, p_company, p_branch) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  UPDATE public.food_product
    SET name = p_name, description = p_description, category = p_category, price_cents = p_price
    WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_product
    RETURNING * INTO updated;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  RETURN jsonb_build_object('id', updated.id, 'name', updated.name, 'description', updated.description,
    'category', updated.category, 'priceCents', updated.price_cents);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_update_product(uuid, uuid, uuid, uuid, text, text, text, integer) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_update_product(uuid, uuid, uuid, uuid, text, text, text, integer) TO planora_runtime;
