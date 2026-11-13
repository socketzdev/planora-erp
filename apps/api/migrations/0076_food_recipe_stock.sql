-- Receita por unidade e baixa de ingredientes transacional no momento do envio/venda.
-- Sem receita cadastrada, o produto NAO provoca baixa presumida.
CREATE TABLE public.food_recipe_ingredient (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 product_id uuid NOT NULL,stock_item_id uuid NOT NULL,
 quantity_per_product numeric(12,3) NOT NULL CHECK(quantity_per_product>0 AND quantity_per_product<=100000),
 PRIMARY KEY(tenant_id,company_id,branch_id,product_id,stock_item_id),
 FOREIGN KEY(tenant_id,company_id,branch_id,product_id)
   REFERENCES public.food_product(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,company_id,branch_id,stock_item_id)
   REFERENCES public.food_stock_item(tenant_id,company_id,branch_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE public.food_recipe_audit (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),product_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 previous jsonb NOT NULL,new_value jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 FOREIGN KEY(tenant_id,company_id,branch_id,product_id)
   REFERENCES public.food_product(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.food_stock_auto_movement (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('table','pos','delivery')),
 source_id uuid NOT NULL,product_id uuid NOT NULL,stock_item_id uuid NOT NULL,
 quantity_used numeric(12,3) NOT NULL CHECK(quantity_used>0),
 stock_movement_id uuid NOT NULL,
 quantity_after numeric(12,3) NOT NULL CHECK(quantity_after>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,source_kind,source_id,product_id,stock_item_id),
 FOREIGN KEY(tenant_id,company_id,branch_id,stock_item_id)
   REFERENCES public.food_stock_item(tenant_id,company_id,branch_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(tenant_id,company_id,branch_id,stock_movement_id)
   REFERENCES public.food_stock_movement(tenant_id,company_id,branch_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX food_stock_auto_movement_stock_idx ON public.food_stock_auto_movement
 (tenant_id,company_id,branch_id,stock_item_id,created_at DESC);
--> statement-breakpoint
ALTER TABLE public.food_recipe_ingredient ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_recipe_ingredient FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_recipe_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_recipe_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_stock_auto_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_stock_auto_movement FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_recipe_ingredient_migration ON public.food_recipe_ingredient
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_recipe_audit_migration ON public.food_recipe_audit
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_stock_auto_movement_migration ON public.food_stock_auto_movement
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_recipe_ingredient_read ON public.food_recipe_ingredient
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_recipe_ingredient.tenant_id
     AND m.company_id=food_recipe_ingredient.company_id
     AND m.branch_id=food_recipe_ingredient.branch_id
     AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_recipe_audit_read ON public.food_recipe_audit
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_recipe_audit.tenant_id
     AND m.company_id=food_recipe_audit.company_id
     AND m.branch_id=food_recipe_audit.branch_id
     AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_stock_auto_movement_read ON public.food_stock_auto_movement
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_stock_auto_movement.tenant_id
     AND m.company_id=food_stock_auto_movement.company_id
     AND m.branch_id=food_stock_auto_movement.branch_id
     AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_recipe_ingredient,public.food_recipe_audit,public.food_stock_auto_movement
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_recipe_ingredient,public.food_recipe_audit,public.food_stock_auto_movement
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_replace_recipe(
 p_tenant uuid,p_company uuid,p_branch uuid,p_product uuid,p_items jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 entry jsonb;stock_id uuid;stock_row public.food_stock_item%ROWTYPE;
 previous jsonb;next_value jsonb;seen uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_items IS NULL OR jsonb_typeof(p_items)<>'array'
   OR jsonb_array_length(p_items)>30 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 -- Controle de concorrência entre edição de receita, vendas e ajustes automáticos.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||':'||p_company::text||':'||p_branch::text,76));
 IF NOT EXISTS(SELECT 1 FROM public.food_product
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_product)
   THEN RETURN jsonb_build_object('error','product_not_found'); END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   IF jsonb_typeof(entry)<>'object' OR entry-'stockItemId'-'quantityPerProduct'<>'{}'::jsonb
     OR jsonb_typeof(entry->'stockItemId')<>'string'
     OR jsonb_typeof(entry->'quantityPerProduct')<>'number'
     OR entry->>'stockItemId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR entry->>'quantityPerProduct' !~ '^(?:[0-9]{1,6})(?:\.[0-9]{1,3})?$'
     OR (entry->>'quantityPerProduct')::numeric<=0
     OR (entry->>'quantityPerProduct')::numeric>100000
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
   stock_id:=(entry->>'stockItemId')::uuid;
   IF stock_id=ANY(seen) THEN RETURN jsonb_build_object('error','invalid'); END IF;
   seen:=array_append(seen,stock_id);
   SELECT * INTO stock_row FROM public.food_stock_item WHERE tenant_id=p_tenant
    AND company_id=p_company AND branch_id=p_branch AND id=stock_id;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','stock_not_found'); END IF;
 END LOOP;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('stockItemId',stock_item_id,
   'quantityPerProduct',quantity_per_product) ORDER BY stock_item_id),'[]'::jsonb)
 INTO previous FROM public.food_recipe_ingredient WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND product_id=p_product;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('stockItemId',(value->>'stockItemId')::uuid,
   'quantityPerProduct',(value->>'quantityPerProduct')::numeric)
   ORDER BY (value->>'stockItemId')::uuid),'[]'::jsonb)
 INTO next_value FROM jsonb_array_elements(p_items);
 IF previous=next_value THEN
   RETURN jsonb_build_object('items',next_value,'replayed',true); END IF;
 DELETE FROM public.food_recipe_ingredient WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND product_id=p_product;
 INSERT INTO public.food_recipe_ingredient(tenant_id,company_id,branch_id,product_id,
   stock_item_id,quantity_per_product)
 SELECT p_tenant,p_company,p_branch,p_product,(value->>'stockItemId')::uuid,
   (value->>'quantityPerProduct')::numeric FROM jsonb_array_elements(p_items);
 INSERT INTO public.food_recipe_audit(tenant_id,company_id,branch_id,product_id,actor,previous,new_value)
 VALUES(p_tenant,p_company,p_branch,p_product,actor,previous,next_value);
 RETURN jsonb_build_object('items',next_value,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_replace_recipe(uuid,uuid,uuid,uuid,jsonb)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_replace_recipe(uuid,uuid,uuid,uuid,jsonb) TO planora_runtime;
--> statement-breakpoint
-- Called EXCLUSIVELY from database triggers. Never from a user-supplied API route.
CREATE FUNCTION public.food_auto_consume_recipe(
 p_tenant uuid,p_company uuid,p_branch uuid,p_product uuid,
 p_quantity integer,p_source_kind text,p_source_id uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ingredient record;remaining numeric(12,3);required numeric(12,3);
 actor text:=NULLIF(current_setting('planora.user_id',true),'');
 movement_id uuid;
BEGIN
 IF p_quantity<1 OR p_quantity>99 OR p_source_kind NOT IN ('table','pos','delivery')
   OR actor IS NULL THEN RAISE EXCEPTION 'FOOD_INVALID_STOCK_SOURCE' USING ERRCODE='P0001'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||':'||p_company::text||':'||p_branch::text,76));
 FOR ingredient IN SELECT r.stock_item_id,r.quantity_per_product
   FROM public.food_recipe_ingredient r
   WHERE r.tenant_id=p_tenant AND r.company_id=p_company
    AND r.branch_id=p_branch AND r.product_id=p_product
   ORDER BY r.stock_item_id LOOP
   required:=ingredient.quantity_per_product*p_quantity;
   -- Cada fonte somente pode ser contabilizada uma vez (mesmo com retry).
   IF EXISTS(SELECT 1 FROM public.food_stock_auto_movement a
     WHERE a.tenant_id=p_tenant AND a.company_id=p_company AND a.branch_id=p_branch
     AND a.source_kind=p_source_kind AND a.source_id=p_source_id
     AND a.product_id=p_product AND a.stock_item_id=ingredient.stock_item_id)
   THEN RAISE EXCEPTION 'FOOD_STOCK_SOURCE_CONFLICT' USING ERRCODE='P0001'; END IF;
   UPDATE public.food_stock_item SET quantity=quantity-required
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND id=ingredient.stock_item_id AND quantity>=required
    RETURNING quantity INTO remaining;
   IF NOT FOUND THEN RAISE EXCEPTION 'FOOD_INSUFFICIENT_STOCK' USING ERRCODE='P0001'; END IF;
   INSERT INTO public.food_stock_movement(tenant_id,company_id,branch_id,item_id,
      delta,reason,note,actor)
   VALUES(p_tenant,p_company,p_branch,ingredient.stock_item_id,-required,'consumo',
     'Baixa automatica: '||p_source_kind,actor)
   RETURNING id INTO movement_id;
   INSERT INTO public.food_stock_auto_movement(tenant_id,company_id,branch_id,
     source_kind,source_id,product_id,stock_item_id,quantity_used,stock_movement_id,quantity_after)
   VALUES(p_tenant,p_company,p_branch,p_source_kind,p_source_id,p_product,
     ingredient.stock_item_id,required,movement_id,remaining);
 END LOOP;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_auto_consume_recipe(uuid,uuid,uuid,uuid,integer,text,uuid)
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.food_stock_consume_trigger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='food_session_item' THEN
   PERFORM public.food_auto_consume_recipe(NEW.tenant_id,NEW.company_id,NEW.branch_id,
    NEW.product_id,NEW.quantity,'table',NEW.id);
 ELSIF TG_TABLE_NAME='food_pos_item' THEN
   PERFORM public.food_auto_consume_recipe(NEW.tenant_id,NEW.company_id,NEW.branch_id,
    NEW.product_id,NEW.quantity,'pos',NEW.sale_id);
 ELSIF TG_TABLE_NAME='food_delivery_item' THEN
   PERFORM public.food_auto_consume_recipe(NEW.tenant_id,NEW.company_id,NEW.branch_id,
    NEW.product_id,NEW.quantity,'delivery',NEW.order_id);
 ELSE
   RAISE EXCEPTION 'FOOD_INVALID_STOCK_SOURCE' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_stock_consume_trigger() FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE TRIGGER food_stock_table_sent AFTER UPDATE OF state ON public.food_session_item
 FOR EACH ROW WHEN (OLD.state='draft' AND NEW.state='sent')
 EXECUTE FUNCTION public.food_stock_consume_trigger();
CREATE TRIGGER food_stock_pos_sale AFTER INSERT ON public.food_pos_item
 FOR EACH ROW EXECUTE FUNCTION public.food_stock_consume_trigger();
CREATE TRIGGER food_stock_delivery_sale AFTER INSERT ON public.food_delivery_item
 FOR EACH ROW EXECUTE FUNCTION public.food_stock_consume_trigger();
