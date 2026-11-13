-- Divisão por itens com validação e auditoria persistente. Sem cobrança externa.
CREATE TABLE public.food_payment_item_assignment (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 payment_id uuid NOT NULL,item_id uuid NOT NULL,
 payer_ordinal smallint NOT NULL CHECK (payer_ordinal BETWEEN 1 AND 30),
 quantity smallint NOT NULL CHECK (quantity BETWEEN 1 AND 99),
 PRIMARY KEY(tenant_id,company_id,branch_id,payment_id,item_id,payer_ordinal),
 FOREIGN KEY(tenant_id,company_id,branch_id,payment_id)
   REFERENCES public.food_payment(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,company_id,branch_id,item_id)
   REFERENCES public.food_session_item(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_payment_item_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_payment_item_assignment FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_payment_item_assignment_migration ON public.food_payment_item_assignment
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_payment_item_assignment_read ON public.food_payment_item_assignment
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
   WHERE m.tenant_id=food_payment_item_assignment.tenant_id
    AND m.company_id=food_payment_item_assignment.company_id
    AND m.branch_id=food_payment_item_assignment.branch_id
    AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_payment_item_assignment FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_payment_item_assignment TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_close_session_by_items(
 p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,p_parts jsonb,p_allocations jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 s public.food_table_session%ROWTYPE;
 payment_row public.food_payment%ROWTYPE;
 item_row public.food_session_item%ROWTYPE;
 alloc jsonb;wanted_item uuid;payer int;qty int;current_qty int;
 num_payers int;per_payer bigint[];seen_pairs text[]:=ARRAY[]::text[];
 per_item jsonb:='{}'::jsonb;normal_input jsonb;previous_alloc jsonb;previous_parts jsonb;
 quote_items bigint;present_items bigint;fee_percent smallint;fee_cents bigint;
 cumulative bigint:=0;fees_previous bigint:=0;fees_next bigint;expected bigint;total bigint;result jsonb;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_parts IS NULL OR jsonb_typeof(p_parts)<>'array' OR p_allocations IS NULL
   OR jsonb_typeof(p_allocations)<>'array' THEN RETURN jsonb_build_object('error','invalid'); END IF;
 num_payers:=jsonb_array_length(p_parts);
 IF num_payers<2 OR num_payers>30 OR jsonb_array_length(p_allocations)<2
   OR jsonb_array_length(p_allocations)>200 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO s FROM public.food_table_session
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
     AND id=p_session AND table_id=p_table FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO payment_row FROM public.food_payment WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND session_id=p_session;
 IF FOUND THEN
   IF payment_row.method<>'mixed' THEN RETURN jsonb_build_object('error','session_closed'); END IF;
   SELECT COALESCE(jsonb_agg(jsonb_build_object('method',method,'amountCents',amount_cents)
     ORDER BY ordinal),'[]'::jsonb) INTO previous_parts FROM public.food_payment_split
     WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND payment_id=payment_row.id;
   SELECT COALESCE(jsonb_agg(jsonb_build_object('itemId',item_id,'payer',payer_ordinal,
     'quantity',quantity) ORDER BY item_id,payer_ordinal),'[]'::jsonb) INTO previous_alloc
     FROM public.food_payment_item_assignment WHERE tenant_id=p_tenant AND company_id=p_company
       AND branch_id=p_branch AND payment_id=payment_row.id;
   SELECT COALESCE(jsonb_agg(value ORDER BY value->>'itemId',lpad(value->>'payer',2,'0')),'[]'::jsonb)
     INTO normal_input FROM jsonb_array_elements(p_allocations);
   IF previous_parts<>p_parts OR previous_alloc<>normal_input
     THEN RETURN jsonb_build_object('error','split_conflict'); END IF;
   RETURN jsonb_build_object('state','closed','method','mixed','amountCents',payment_row.amount_cents,
     'feeCents',payment_row.fee_cents,'replayed',true);
 END IF;
 IF s.state<>'awaiting_bill' OR s.bill_fee_percent IS NULL
   THEN RETURN jsonb_build_object('error','bill_not_requested'); END IF;
 IF EXISTS(SELECT 1 FROM public.food_session_item WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND session_id=p_session AND state='draft')
   THEN RETURN jsonb_build_object('error','pending_drafts'); END IF;
 SELECT COALESCE(SUM(i.unit_price_cents::bigint*i.quantity),0) INTO present_items
   FROM public.food_session_item i WHERE i.tenant_id=p_tenant AND i.company_id=p_company
     AND i.branch_id=p_branch AND i.session_id=p_session AND i.state<>'cancelled';
 quote_items:=s.bill_item_cents;
 IF quote_items<>present_items OR quote_items<=0
   THEN RETURN jsonb_build_object('error','amount_changed'); END IF;
 fee_percent:=CASE WHEN s.fee_waived THEN 0 ELSE s.bill_fee_percent END;
 fee_cents:=(quote_items*fee_percent+50)/100;
 total:=quote_items+fee_cents;
 per_payer:=ARRAY(SELECT 0::bigint FROM generate_series(1,num_payers));
 FOR alloc IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
   IF jsonb_typeof(alloc)<>'object' OR alloc-'itemId'-'payer'-'quantity'<>'{}'::jsonb
     OR jsonb_typeof(alloc->'itemId')<>'string'
     OR jsonb_typeof(alloc->'payer')<>'number'
     OR jsonb_typeof(alloc->'quantity')<>'number'
     OR alloc->>'itemId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR alloc->>'payer' !~ '^[1-9][0-9]?$'
     OR alloc->>'quantity' !~ '^[1-9][0-9]?$'
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
   payer:=(alloc->>'payer')::int;
   qty:=(alloc->>'quantity')::int;
   IF payer>num_payers OR qty>99 THEN RETURN jsonb_build_object('error','invalid'); END IF;
   wanted_item:=(alloc->>'itemId')::uuid;
   IF (wanted_item::text||':'||payer::text)=ANY(seen_pairs) THEN
     RETURN jsonb_build_object('error','invalid'); END IF;
   seen_pairs:=array_append(seen_pairs,wanted_item::text||':'||payer::text);
   SELECT * INTO item_row FROM public.food_session_item i WHERE i.tenant_id=p_tenant
     AND i.company_id=p_company AND i.branch_id=p_branch AND i.session_id=p_session
     AND i.id=wanted_item AND i.state<>'cancelled' FOR SHARE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','invalid'); END IF;
   current_qty:=COALESCE((per_item->>wanted_item::text)::int,0)+qty;
   IF current_qty>item_row.quantity THEN RETURN jsonb_build_object('error','invalid'); END IF;
   per_item:=jsonb_set(per_item,ARRAY[wanted_item::text],to_jsonb(current_qty),true);
   per_payer[payer]:=per_payer[payer]+item_row.unit_price_cents::bigint*qty;
 END LOOP;
 FOR item_row IN SELECT * FROM public.food_session_item i WHERE i.tenant_id=p_tenant
   AND i.company_id=p_company AND i.branch_id=p_branch AND i.session_id=p_session
   AND i.state<>'cancelled' LOOP
   IF COALESCE((per_item->>item_row.id::text)::int,0)<>item_row.quantity
     THEN RETURN jsonb_build_object('error','invalid'); END IF;
 END LOOP;
 IF (SELECT COALESCE(SUM(v),0) FROM unnest(per_payer) AS v)<>quote_items
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 FOR payer IN 1..num_payers LOOP
   cumulative:=cumulative+per_payer[payer];
   fees_next:=trunc(cumulative::numeric*fee_cents/quote_items)::bigint;
   expected:=per_payer[payer]+fees_next-fees_previous;
   fees_previous:=fees_next;
   IF expected<=0 OR jsonb_typeof(p_parts->(payer-1))<>'object'
     OR (p_parts->(payer-1))->>'amountCents'<>expected::text
     THEN RETURN jsonb_build_object('error','amount_changed','totalCents',total); END IF;
 END LOOP;
 result:=public.food_close_session_split(p_tenant,p_company,p_branch,p_table,p_session,p_parts);
 IF result->>'state'<>'closed' THEN RETURN result; END IF;
 SELECT * INTO payment_row FROM public.food_payment WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND session_id=p_session;
 FOR alloc IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
   INSERT INTO public.food_payment_item_assignment
     (tenant_id,company_id,branch_id,payment_id,item_id,payer_ordinal,quantity)
   VALUES(p_tenant,p_company,p_branch,payment_row.id,(alloc->>'itemId')::uuid,
     (alloc->>'payer')::int,(alloc->>'quantity')::int);
 END LOOP;
 RETURN result;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_close_session_by_items(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb)
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_close_session_by_items(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb)
 TO planora_runtime;
