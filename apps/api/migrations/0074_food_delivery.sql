-- Delivery manual: pedido persistente, estados auditados e caixa somente após recebimento.
-- Sem gateway, cálculo de frete, rastreamento GPS ou emissão fiscal.
CREATE TABLE public.food_delivery_order (
  tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
  request_key uuid NOT NULL, request_payload jsonb NOT NULL,
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 1 AND 100 AND customer_name !~ '[[:cntrl:]]'),
  phone text NOT NULL CHECK (phone ~ '^[0-9]{8,13}$'),
  address text NOT NULL CHECK (length(btrim(address)) BETWEEN 5 AND 240 AND address !~ '[[:cntrl:]]'),
  notes text NOT NULL DEFAULT '' CHECK (length(notes)<=300 AND notes !~ '[[:cntrl:]]'),
  state text NOT NULL DEFAULT 'received'
    CHECK (state IN ('received','preparing','ready','out_for_delivery','delivered','cancelled')),
  total_cents bigint NOT NULL CHECK (total_cents BETWEEN 1 AND 10000000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
  paid_at timestamptz,paid_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
  paid_method text CHECK (paid_method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
  PRIMARY KEY (tenant_id,company_id,branch_id,id),
  CONSTRAINT food_delivery_request_unique UNIQUE(tenant_id,company_id,branch_id,created_by,request_key),
  FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE,
  CHECK ((paid_at IS NULL)=(paid_by IS NULL) AND (paid_at IS NULL)=(paid_method IS NULL)),
  CHECK (paid_at IS NULL OR state='delivered')
);
--> statement-breakpoint
CREATE INDEX food_delivery_order_branch_idx
 ON public.food_delivery_order(tenant_id,company_id,branch_id,created_at DESC,id DESC);
--> statement-breakpoint
CREATE TABLE public.food_delivery_item (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,order_id uuid NOT NULL,
 product_id uuid NOT NULL,
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
 unit_price_cents integer NOT NULL CHECK(unit_price_cents BETWEEN 1 AND 10000000),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 99),
 PRIMARY KEY (tenant_id,company_id,branch_id,order_id,product_id),
 FOREIGN KEY (tenant_id,company_id,branch_id,order_id)
   REFERENCES public.food_delivery_order(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.food_delivery_event (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(), order_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 event text NOT NULL CHECK (event IN ('created','preparing','ready','out_for_delivery','delivered','cancelled','paid')),
 at timestamptz NOT NULL DEFAULT clock_timestamp(),
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 PRIMARY KEY (tenant_id,company_id,branch_id,id),
 FOREIGN KEY (tenant_id,company_id,branch_id,order_id)
  REFERENCES public.food_delivery_order(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_delivery_event_order_idx ON public.food_delivery_event
 (tenant_id,company_id,branch_id,order_id,at,id);
--> statement-breakpoint
ALTER TABLE public.food_delivery_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_delivery_order FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_delivery_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_delivery_item FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_delivery_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_delivery_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_delivery_order_migration ON public.food_delivery_order FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_delivery_item_migration ON public.food_delivery_item FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_delivery_event_migration ON public.food_delivery_event FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_delivery_order_read ON public.food_delivery_order FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m WHERE m.tenant_id=food_delivery_order.tenant_id
    AND m.company_id=food_delivery_order.company_id AND m.branch_id=food_delivery_order.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_delivery_item_read ON public.food_delivery_item FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m WHERE m.tenant_id=food_delivery_item.tenant_id
    AND m.company_id=food_delivery_item.company_id AND m.branch_id=food_delivery_item.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_delivery_event_read ON public.food_delivery_event FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m WHERE m.tenant_id=food_delivery_event.tenant_id
    AND m.company_id=food_delivery_event.company_id AND m.branch_id=food_delivery_event.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_delivery_order,public.food_delivery_item,public.food_delivery_event
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_delivery_order,public.food_delivery_item,public.food_delivery_event TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_delivery_create(
 p_tenant uuid,p_company uuid,p_branch uuid,p_customer text,p_phone text,p_address text,
 p_notes text,p_items jsonb,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 actor text:=NULLIF(current_setting('planora.user_id',true),'');
 entry jsonb;product_row public.food_product%ROWTYPE;
 existing public.food_delivery_order%ROWTYPE;
 fresh_id uuid;product_id uuid;quantity integer;
 seen uuid[]:=ARRAY[]::uuid[]; total bigint:=0;
 request_value jsonb;
BEGIN
 IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_key IS NULL OR p_customer IS NULL OR length(btrim(p_customer)) NOT BETWEEN 1 AND 100
  OR p_customer ~ '[[:cntrl:]]' OR p_phone IS NULL OR p_phone !~ '^[0-9]{8,13}$'
  OR p_address IS NULL OR length(btrim(p_address)) NOT BETWEEN 5 AND 240 OR p_address ~ '[[:cntrl:]]'
  OR p_notes IS NULL OR length(p_notes)>300 OR p_notes ~ '[[:cntrl:]]'
  OR p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50
 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   IF jsonb_typeof(entry)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(entry))<>2
     OR jsonb_typeof(entry->'productId')<>'string' OR jsonb_typeof(entry->'quantity')<>'number'
     OR entry->>'productId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR entry->>'quantity' !~ '^[1-9][0-9]?$'
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
   product_id:=(entry->>'productId')::uuid;
   quantity:=(entry->>'quantity')::int;
   IF product_id=ANY(seen) THEN RETURN jsonb_build_object('error','invalid'); END IF;
   seen:=array_append(seen,product_id);
 END LOOP;
 request_value:=jsonb_build_object('customerName',p_customer,'phone',p_phone,'address',p_address,
   'notes',p_notes,'items',p_items);
 -- Serializa reenvios concorrentes da mesma tentativa sem travar outras vendas.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text||p_company::text||p_branch::text||actor||p_key::text,0));
 SELECT * INTO existing FROM public.food_delivery_order WHERE tenant_id=p_tenant AND company_id=p_company
   AND branch_id=p_branch AND created_by=actor AND request_key=p_key FOR UPDATE;
 IF FOUND THEN
   IF existing.request_payload<>request_value THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   RETURN jsonb_build_object('id',existing.id,'totalCents',existing.total_cents,'replayed',true);
 END IF;
 -- Os preços são SEMPRE obtidos do catálogo autorizado no servidor.
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   product_id:=(entry->>'productId')::uuid;
   quantity:=(entry->>'quantity')::int;
   SELECT * INTO product_row FROM public.food_product WHERE tenant_id=p_tenant AND company_id=p_company
     AND branch_id=p_branch AND id=product_id FOR SHARE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','product_not_found'); END IF;
   total:=total+product_row.price_cents::bigint*quantity;
   IF total>10000000000 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 END LOOP;
 INSERT INTO public.food_delivery_order(tenant_id,company_id,branch_id,created_by,request_key,
   request_payload,customer_name,phone,address,notes,total_cents,updated_by)
 VALUES(p_tenant,p_company,p_branch,actor,p_key,request_value,p_customer,p_phone,p_address,p_notes,total,actor)
 RETURNING id INTO fresh_id;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   product_id:=(entry->>'productId')::uuid;
   quantity:=(entry->>'quantity')::int;
   SELECT * INTO product_row FROM public.food_product WHERE tenant_id=p_tenant AND company_id=p_company
     AND branch_id=p_branch AND id=product_id;
   INSERT INTO public.food_delivery_item(tenant_id,company_id,branch_id,order_id,product_id,name,
     unit_price_cents,quantity)
   VALUES(p_tenant,p_company,p_branch,fresh_id,product_id,product_row.name,product_row.price_cents,quantity);
 END LOOP;
 INSERT INTO public.food_delivery_event(tenant_id,company_id,branch_id,order_id,actor,event)
 VALUES(p_tenant,p_company,p_branch,fresh_id,actor,'created');
 RETURN jsonb_build_object('id',fresh_id,'totalCents',total,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_delivery_create(uuid,uuid,uuid,text,text,text,text,jsonb,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_delivery_create(uuid,uuid,uuid,text,text,text,text,jsonb,uuid)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_delivery_transition(
 p_tenant uuid,p_company uuid,p_branch uuid,p_order uuid,p_next text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 current_order public.food_delivery_order%ROWTYPE;
BEGIN
 IF NOT public.food_lock_service_manage(p_tenant,p_company,p_branch)
  THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_next NOT IN ('preparing','ready','out_for_delivery','delivered','cancelled')
  THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO current_order FROM public.food_delivery_order WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF current_order.state=p_next THEN RETURN jsonb_build_object('state',p_next,'replayed',true); END IF;
 IF NOT (
   (current_order.state='received' AND p_next IN ('preparing','cancelled'))
   OR (current_order.state='preparing' AND p_next IN ('ready','cancelled'))
   OR (current_order.state='ready' AND p_next IN ('out_for_delivery','cancelled'))
   OR (current_order.state='out_for_delivery' AND p_next='delivered')
 ) THEN RETURN jsonb_build_object('error','invalid_transition','state',current_order.state); END IF;
 UPDATE public.food_delivery_order SET state=p_next,updated_at=clock_timestamp(),updated_by=actor
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_order;
 INSERT INTO public.food_delivery_event(tenant_id,company_id,branch_id,order_id,actor,event)
 VALUES(p_tenant,p_company,p_branch,p_order,actor,p_next);
 RETURN jsonb_build_object('state',p_next,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_delivery_transition(uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_delivery_transition(uuid,uuid,uuid,uuid,text) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_delivery_receive(
 p_tenant uuid,p_company uuid,p_branch uuid,p_order uuid,p_method text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 current_order public.food_delivery_order%ROWTYPE;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
  THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher')
  THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO current_order FROM public.food_delivery_order WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND id=p_order FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF current_order.paid_at IS NOT NULL THEN
   IF current_order.paid_method<>p_method THEN RETURN jsonb_build_object('error','method_conflict'); END IF;
   RETURN jsonb_build_object('amountCents',current_order.total_cents,'method',p_method,'replayed',true);
 END IF;
 IF current_order.state<>'delivered' THEN
   RETURN jsonb_build_object('error','not_delivered','state',current_order.state);
 END IF;
 UPDATE public.food_delivery_order SET paid_at=clock_timestamp(),paid_by=actor,paid_method=p_method,
   updated_at=clock_timestamp(),updated_by=actor
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_order;
 INSERT INTO public.food_delivery_event(tenant_id,company_id,branch_id,order_id,actor,event,details)
 VALUES(p_tenant,p_company,p_branch,p_order,actor,'paid',
   jsonb_build_object('method',p_method,'amountCents',current_order.total_cents));
 RETURN jsonb_build_object('amountCents',current_order.total_cents,'method',p_method,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_delivery_receive(uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_delivery_receive(uuid,uuid,uuid,uuid,text) TO planora_runtime;
