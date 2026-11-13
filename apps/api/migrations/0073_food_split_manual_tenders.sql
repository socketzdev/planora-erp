-- Pagamento dividido: fechamento atômico, com comprovantes manuais por pessoa.
-- O resumo de caixa continua sendo exatamente uma linha em food_payment.
ALTER TABLE public.food_payment DROP CONSTRAINT food_payment_method_check;
ALTER TABLE public.food_payment ADD CONSTRAINT food_payment_method_check
  CHECK (method IN ('cash','pix','card_credit','card_debit','meal_voucher','mixed'));
--> statement-breakpoint
CREATE TABLE public.food_payment_split (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 30),
  method text NOT NULL CHECK (method IN ('cash','pix','card_credit','card_debit','meal_voucher')),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000000),
  PRIMARY KEY (tenant_id,company_id,branch_id,payment_id,ordinal),
  FOREIGN KEY (tenant_id,company_id,branch_id,payment_id)
    REFERENCES public.food_payment (tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_payment_split ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_payment_split FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_payment_split_maintenance ON public.food_payment_split
  FOR ALL TO planora_migration USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY food_payment_split_read ON public.food_payment_split
  FOR SELECT TO planora_runtime
  USING (public.food_company_enabled(tenant_id,company_id)
    AND EXISTS (SELECT 1 FROM public.branch b
      WHERE b.tenant_id=food_payment_split.tenant_id
        AND b.company_id=food_payment_split.company_id
        AND b.id=food_payment_split.branch_id));
--> statement-breakpoint
REVOKE ALL ON public.food_payment_split FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_payment_split TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_close_session_split(
  p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,p_session uuid,p_parts jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor text := NULLIF(current_setting('planora.user_id',true),'');
  session_row public.food_table_session%ROWTYPE;
  payment_row public.food_payment%ROWTYPE;
  item_total bigint;
  item_count bigint;
  fee_percent smallint;
  fee_cents bigint;
  payable bigint;
  submitted bigint := 0;
  part jsonb;
  part_method text;
  part_cents bigint;
  part_number integer := 0;
  previous_parts jsonb;
BEGIN
  -- A autorização de caixa é conferida novamente DENTRO da transação SQL.
  -- Um garçom escalado não pode registrar receita nem por SQL direto.
  IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch) THEN
    RETURN jsonb_build_object('error','forbidden');
  END IF;
  IF p_parts IS NULL OR jsonb_typeof(p_parts)<>'array' THEN
    RETURN jsonb_build_object('error','invalid_split');
  END IF;
  IF jsonb_array_length(p_parts)<2 OR jsonb_array_length(p_parts)>30 THEN
    RETURN jsonb_build_object('error','invalid_split');
  END IF;
  FOR part IN SELECT value FROM jsonb_array_elements(p_parts) LOOP
    IF jsonb_typeof(part)<>'object' THEN
      RETURN jsonb_build_object('error','invalid_split');
    END IF;
    IF NOT (part ? 'method') OR NOT (part ? 'amountCents')
       OR part - 'method' - 'amountCents' <> '{}'::jsonb
       OR jsonb_typeof(part->'method')<>'string'
       OR jsonb_typeof(part->'amountCents')<>'number' THEN
      RETURN jsonb_build_object('error','invalid_split');
    END IF;
    part_method := part->>'method';
    IF part_method NOT IN ('cash','pix','card_credit','card_debit','meal_voucher')
       OR part->>'amountCents' !~ '^[1-9][0-9]{0,10}$' THEN
      RETURN jsonb_build_object('error','invalid_split');
    END IF;
    part_cents := (part->>'amountCents')::bigint;
    IF part_cents>10000000000 THEN
      RETURN jsonb_build_object('error','invalid_split');
    END IF;
    submitted := submitted + part_cents;
    IF submitted>10000000000 THEN
      RETURN jsonb_build_object('error','invalid_split');
    END IF;
  END LOOP;
  SELECT * INTO session_row FROM public.food_table_session
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
     AND id=p_session AND table_id=p_table FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  SELECT * INTO payment_row FROM public.food_payment
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND session_id=p_session;
  IF FOUND THEN
    IF payment_row.method<>'mixed' THEN RETURN jsonb_build_object('error','session_closed'); END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('method',method,'amountCents',amount_cents)
      ORDER BY ordinal),'[]'::jsonb) INTO previous_parts
      FROM public.food_payment_split
      WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND payment_id=payment_row.id;
    IF previous_parts<>p_parts THEN RETURN jsonb_build_object('error','split_conflict'); END IF;
    RETURN jsonb_build_object('state','closed','method','mixed','amountCents',payment_row.amount_cents,
      'feeCents',payment_row.fee_cents,'replayed',true);
  END IF;
  IF session_row.state='closed' THEN RETURN jsonb_build_object('error','session_closed'); END IF;
  IF EXISTS (SELECT 1 FROM public.food_session_item
     WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch
       AND session_id=p_session AND state='draft') THEN
    RETURN jsonb_build_object('error','pending_drafts');
  END IF;
  SELECT COALESCE(SUM(i.unit_price_cents*i.quantity),0),COUNT(*)
    INTO item_total,item_count FROM public.food_session_item i
    WHERE i.tenant_id=p_tenant AND i.company_id=p_company AND i.branch_id=p_branch
      AND i.session_id=p_session AND i.state<>'cancelled';
  IF item_count=0 THEN RETURN jsonb_build_object('error','empty_session'); END IF;
  IF session_row.bill_fee_percent IS NOT NULL THEN
    fee_percent:=session_row.bill_fee_percent;
    item_total:=session_row.bill_item_cents;
  ELSE
    SELECT COALESCE(c.service_fee_percent,0)::smallint INTO fee_percent
      FROM public.food_branch_config c
      WHERE c.tenant_id=p_tenant AND c.company_id=p_company AND c.branch_id=p_branch;
    fee_percent:=COALESCE(fee_percent,0);
  END IF;
  IF session_row.fee_waived THEN fee_percent:=0; END IF;
  fee_cents:=(item_total*fee_percent+50)/100;
  payable:=item_total+fee_cents;
  IF submitted<>payable THEN
    RETURN jsonb_build_object('error','amount_changed','totalCents',payable);
  END IF;
  INSERT INTO public.food_payment
    (tenant_id,company_id,branch_id,session_id,method,amount_cents,fee_cents,received_by)
    VALUES (p_tenant,p_company,p_branch,p_session,'mixed',payable,fee_cents,actor)
    RETURNING * INTO payment_row;
  FOR part IN SELECT value FROM jsonb_array_elements(p_parts) LOOP
    part_number:=part_number+1;
    INSERT INTO public.food_payment_split
      (tenant_id,company_id,branch_id,payment_id,ordinal,method,amount_cents)
      VALUES (p_tenant,p_company,p_branch,payment_row.id,part_number,
        part->>'method',(part->>'amountCents')::bigint);
  END LOOP;
  UPDATE public.food_table_session SET state='closed',closed_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_session;
  UPDATE public.food_table SET status='free'
    WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_table;
  PERFORM public.food_session_insert_event(p_tenant,p_company,p_branch,p_session,actor,'session_closed',
    jsonb_build_object('method','mixed','amountCents',payable,'itemCents',item_total,
      'feeCents',fee_cents,'feeWaived',session_row.fee_waived,'splitCount',part_number));
  RETURN jsonb_build_object('state','closed','method','mixed','amountCents',payable,
    'feeCents',fee_cents,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_close_session_split(uuid,uuid,uuid,uuid,uuid,jsonb)
  FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_close_session_split(uuid,uuid,uuid,uuid,uuid,jsonb)
  TO planora_runtime;
