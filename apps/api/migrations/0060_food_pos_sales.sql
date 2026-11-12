-- PDV de balcão com venda integral, preço fixado no servidor, idempotência e RLS.
-- Pagamentos são lançamentos MANUAIS, não confirmações de gateway/adquirente.
CREATE TABLE public.food_pos_sale (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL, request_payload jsonb NOT NULL,
  method text NOT NULL CHECK (method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_pos_sale_request_unique UNIQUE (tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY (tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_pos_sale_company_date_idx ON public.food_pos_sale (tenant_id,company_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE public.food_pos_item (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, branch_id uuid NOT NULL,
  sale_id uuid NOT NULL, product_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents BETWEEN 1 AND 10000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  PRIMARY KEY (tenant_id,company_id,branch_id,sale_id,product_id),
  FOREIGN KEY (tenant_id,company_id,branch_id,sale_id) REFERENCES public.food_pos_sale(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,company_id,branch_id,product_id) REFERENCES public.food_product(tenant_id,company_id,branch_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
ALTER TABLE public.food_pos_sale ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_pos_sale FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_pos_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_pos_item FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_pos_sale_maintenance ON public.food_pos_sale FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_pos_item_maintenance ON public.food_pos_item FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_pos_sale_read ON public.food_pos_sale FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_pos_sale.tenant_id AND b.company_id=food_pos_sale.company_id AND b.id=food_pos_sale.branch_id)
    AND EXISTS (SELECT 1 FROM public.membership_branch_scope m WHERE m.tenant_id=food_pos_sale.tenant_id AND m.company_id=food_pos_sale.company_id
      AND m.branch_id=food_pos_sale.branch_id AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
CREATE POLICY food_pos_item_read ON public.food_pos_item FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b WHERE b.tenant_id=food_pos_item.tenant_id AND b.company_id=food_pos_item.company_id AND b.id=food_pos_item.branch_id)
    AND EXISTS (SELECT 1 FROM public.membership_branch_scope m WHERE m.tenant_id=food_pos_item.tenant_id AND m.company_id=food_pos_item.company_id
      AND m.branch_id=food_pos_item.branch_id AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_pos_sale,public.food_pos_item FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
GRANT SELECT ON public.food_pos_sale,public.food_pos_item TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_pos_checkout(
  p_tenant uuid,p_company uuid,p_branch uuid,p_lines jsonb,p_method text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id',true),'');
  line jsonb;
  line_id uuid;
  line_quantity integer;
  product_row public.food_product%ROWTYPE;
  existing public.food_pos_sale%ROWTYPE;
  fresh_id uuid;
  seen uuid[] := ARRAY[]::uuid[];
  total bigint := 0;
  items jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch) THEN
    RETURN jsonb_build_object('error','forbidden');
  END IF;
  IF p_key IS NULL OR p_method IS NULL OR p_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher')
     OR p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 50 THEN
    RETURN jsonb_build_object('error','invalid');
  END IF;
  -- Valida a carga antes de qualquer alteração, inclusive para replays.
  FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    IF jsonb_typeof(line)<>'object'
      OR (SELECT count(*) FROM jsonb_object_keys(line))<>2
      OR jsonb_typeof(line->'productId')<>'string'
      OR jsonb_typeof(line->'quantity')<>'number'
      OR (line->>'productId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR (line->>'quantity') !~ '^[1-9][0-9]?$'
      OR (line->>'quantity')::int > 99 THEN
      RETURN jsonb_build_object('error','invalid');
    END IF;
    line_id := (line->>'productId')::uuid;
    IF line_id=ANY(seen) THEN RETURN jsonb_build_object('error','invalid'); END IF;
    seen := array_append(seen,line_id);
  END LOOP;
  SELECT * INTO existing FROM public.food_pos_sale
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
      AND created_by=actor AND request_key=p_key FOR UPDATE;
  IF FOUND THEN
    IF existing.method<>p_method OR existing.request_payload<>p_lines THEN
      RETURN jsonb_build_object('error','idempotency_conflict');
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('productId',i.product_id,'name',i.name,'unitPriceCents',i.unit_price_cents,'quantity',i.quantity)
      ORDER BY i.name),'[]'::jsonb) INTO items
      FROM public.food_pos_item i WHERE i.tenant_id=p_tenant AND i.company_id=p_company AND i.branch_id=p_branch AND i.sale_id=existing.id;
    RETURN jsonb_build_object('sale',jsonb_build_object('id',existing.id,'method',existing.method,
      'amountCents',existing.amount_cents,'createdAt',existing.created_at,'items',items),'replayed',true);
  END IF;
  items := '[]'::jsonb;
  FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    line_id := (line->>'productId')::uuid;
    line_quantity := (line->>'quantity')::int;
    SELECT * INTO product_row FROM public.food_product
      WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=line_id FOR SHARE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error','product_not_found'); END IF;
    total := total + product_row.price_cents::bigint * line_quantity;
    IF total>10000000000 THEN RETURN jsonb_build_object('error','invalid'); END IF;
    items := items || jsonb_build_array(jsonb_build_object('productId',line_id,'name',product_row.name,
      'unitPriceCents',product_row.price_cents,'quantity',line_quantity));
  END LOOP;
  INSERT INTO public.food_pos_sale(tenant_id,company_id,branch_id,created_by,request_key,request_payload,method,amount_cents)
    VALUES(p_tenant,p_company,p_branch,actor,p_key,p_lines,p_method,total)
    ON CONFLICT ON CONSTRAINT food_pos_sale_request_unique DO NOTHING RETURNING id INTO fresh_id;
  IF fresh_id IS NULL THEN
    SELECT * INTO existing FROM public.food_pos_sale
      WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
        AND created_by=actor AND request_key=p_key FOR UPDATE;
    IF NOT FOUND OR existing.method<>p_method OR existing.request_payload<>p_lines THEN
      RETURN jsonb_build_object('error','idempotency_conflict');
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('productId',i.product_id,'name',i.name,'unitPriceCents',i.unit_price_cents,'quantity',i.quantity)
      ORDER BY i.name),'[]'::jsonb) INTO items
      FROM public.food_pos_item i WHERE i.tenant_id=p_tenant AND i.company_id=p_company AND i.branch_id=p_branch AND i.sale_id=existing.id;
    RETURN jsonb_build_object('sale',jsonb_build_object('id',existing.id,'method',existing.method,
      'amountCents',existing.amount_cents,'createdAt',existing.created_at,'items',items),'replayed',true);
  END IF;
  INSERT INTO public.food_pos_item(tenant_id,company_id,branch_id,sale_id,product_id,name,unit_price_cents,quantity)
    SELECT p_tenant,p_company,p_branch,fresh_id,(entry->>'productId')::uuid,entry->>'name',
      (entry->>'unitPriceCents')::int,(entry->>'quantity')::int FROM jsonb_array_elements(items) entry;
  RETURN jsonb_build_object('sale',jsonb_build_object('id',fresh_id,'method',p_method,
    'amountCents',total,'createdAt',(SELECT created_at FROM public.food_pos_sale
      WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=fresh_id),'items',items),'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_pos_checkout(uuid,uuid,uuid,jsonb,text,uuid) FROM PUBLIC,planora_control,planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_pos_checkout(uuid,uuid,uuid,jsonb,text,uuid) TO planora_runtime;
