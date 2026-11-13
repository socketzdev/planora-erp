-- Caixa manual por turno: abertura, recebimentos em dinheiro, suprimento, sangria e fechamento.
-- Não movimenta conta bancária, não comprova Pix/cartão, não cria gateway.
CREATE TABLE public.food_cash_shift (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 opened_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 open_request_key uuid NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 opening_cash_cents bigint NOT NULL CHECK(opening_cash_cents BETWEEN 0 AND 10000000000),
 closed_at timestamptz,
 closed_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
 counted_cash_cents bigint CHECK(counted_cash_cents BETWEEN 0 AND 10000000000),
 expected_cash_cents bigint CHECK(expected_cash_cents BETWEEN 0 AND 10000000000),
 difference_cents bigint,
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 UNIQUE(tenant_id,company_id,branch_id,opened_by,open_request_key),
 FOREIGN KEY(tenant_id,company_id,branch_id) REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE,
 CHECK((closed_at IS NULL AND closed_by IS NULL AND counted_cash_cents IS NULL
    AND expected_cash_cents IS NULL AND difference_cents IS NULL) OR
  (closed_at IS NOT NULL AND closed_by IS NOT NULL AND counted_cash_cents IS NOT NULL
    AND expected_cash_cents IS NOT NULL AND difference_cents=counted_cash_cents-expected_cash_cents))
);
--> statement-breakpoint
CREATE UNIQUE INDEX food_cash_shift_single_open ON public.food_cash_shift
 (tenant_id,company_id,branch_id) WHERE closed_at IS NULL;
--> statement-breakpoint
CREATE TABLE public.food_cash_shift_movement (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),shift_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_key uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('suprimento','sangria')),
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000000),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=120 AND note !~ '[[:cntrl:]]'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 UNIQUE(tenant_id,company_id,branch_id,shift_id,actor,request_key),
 FOREIGN KEY(tenant_id,company_id,branch_id,shift_id)
   REFERENCES public.food_cash_shift(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_cash_shift_movement_time ON public.food_cash_shift_movement
 (tenant_id,company_id,branch_id,shift_id,created_at);
--> statement-breakpoint
CREATE TABLE public.food_cash_shift_tender (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 shift_id uuid NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('table','pos','delivery')),
 source_id uuid NOT NULL,
 source_part smallint NOT NULL DEFAULT 0 CHECK(source_part BETWEEN 0 AND 30),
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000000),
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,source_kind,source_id,source_part),
 FOREIGN KEY(tenant_id,company_id,branch_id,shift_id)
   REFERENCES public.food_cash_shift(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_cash_shift_tender_shift_idx ON public.food_cash_shift_tender
 (tenant_id,company_id,branch_id,shift_id,created_at);
--> statement-breakpoint
ALTER TABLE public.food_cash_shift ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_cash_shift FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_cash_shift_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_cash_shift_movement FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_cash_shift_tender ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_cash_shift_tender FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_cash_shift_migration ON public.food_cash_shift
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_cash_shift_movement_migration ON public.food_cash_shift_movement
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_cash_shift_tender_migration ON public.food_cash_shift_tender
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_cash_shift_read ON public.food_cash_shift
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_cash_shift.tenant_id AND m.company_id=food_cash_shift.company_id
      AND m.branch_id=food_cash_shift.branch_id
      AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_cash_shift_movement_read ON public.food_cash_shift_movement
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_cash_shift_movement.tenant_id AND m.company_id=food_cash_shift_movement.company_id
      AND m.branch_id=food_cash_shift_movement.branch_id
      AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_cash_shift_tender_read ON public.food_cash_shift_tender
 FOR SELECT TO planora_runtime USING(public.food_company_enabled(tenant_id,company_id)
  AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
    WHERE m.tenant_id=food_cash_shift_tender.tenant_id AND m.company_id=food_cash_shift_tender.company_id
      AND m.branch_id=food_cash_shift_tender.branch_id
      AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_cash_shift,public.food_cash_shift_movement,public.food_cash_shift_tender
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_cash_shift,public.food_cash_shift_movement,public.food_cash_shift_tender
 TO planora_runtime;
--> statement-breakpoint
-- O turno aberto recebe dinheiro em espécie. O trigger bloqueia o turno ao
-- registrar o recibo, serializando pagamento e fechamento sem inventar status bancário.
CREATE FUNCTION public.food_cash_shift_attach_trigger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid;v_company uuid;v_branch uuid;v_source_kind text;
 v_source_id uuid;v_part smallint:=0;v_amount bigint:=0;v_shift uuid;
 actor text:=NULLIF(current_setting('planora.user_id',true),'');
BEGIN
 v_tenant:=NEW.tenant_id;v_company:=NEW.company_id;v_branch:=NEW.branch_id;
 IF TG_TABLE_NAME='food_payment' THEN
   v_source_kind:='table';v_source_id:=NEW.id;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_payment_split' THEN
   v_source_kind:='table';v_source_id:=NEW.payment_id;v_part:=NEW.ordinal;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_pos_sale' THEN
   v_source_kind:='pos';v_source_id:=NEW.id;
   IF NEW.method='cash' THEN v_amount:=NEW.amount_cents; END IF;
 ELSIF TG_TABLE_NAME='food_delivery_order' THEN
   v_source_kind:='delivery';v_source_id:=NEW.id;
   IF NEW.paid_method='cash' THEN v_amount:=NEW.total_cents; END IF;
 ELSE
   RETURN NEW;
 END IF;
 IF v_amount<=0 THEN RETURN NEW; END IF;
 IF actor IS NULL THEN RAISE EXCEPTION 'FOOD_CASH_ACTOR_MISSING' USING ERRCODE='P0001'; END IF;
 SELECT id INTO v_shift FROM public.food_cash_shift
   WHERE tenant_id=v_tenant AND company_id=v_company AND branch_id=v_branch
     AND closed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 INSERT INTO public.food_cash_shift_tender(tenant_id,company_id,branch_id,shift_id,
   source_kind,source_id,source_part,amount_cents,actor)
 VALUES(v_tenant,v_company,v_branch,v_shift,v_source_kind,v_source_id,v_part,v_amount,actor);
 RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_shift_attach_trigger()
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
--> statement-breakpoint
CREATE TRIGGER food_cash_table_tender AFTER INSERT ON public.food_payment
 FOR EACH ROW EXECUTE FUNCTION public.food_cash_shift_attach_trigger();
CREATE TRIGGER food_cash_split_tender AFTER INSERT ON public.food_payment_split
 FOR EACH ROW EXECUTE FUNCTION public.food_cash_shift_attach_trigger();
CREATE TRIGGER food_cash_pos_tender AFTER INSERT ON public.food_pos_sale
 FOR EACH ROW EXECUTE FUNCTION public.food_cash_shift_attach_trigger();
CREATE TRIGGER food_cash_delivery_tender AFTER UPDATE OF paid_at ON public.food_delivery_order
 FOR EACH ROW WHEN (OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL)
 EXECUTE FUNCTION public.food_cash_shift_attach_trigger();
--> statement-breakpoint
CREATE FUNCTION public.food_cash_shift_totals(
 p_tenant uuid,p_company uuid,p_branch uuid,p_shift uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE shift public.food_cash_shift%ROWTYPE;received bigint;supplied bigint;withdrawn bigint;expected bigint;
BEGIN
 -- Proteger também a chamada direta do runtime, não apenas o endpoint HTTP.
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch) THEN RETURN NULL; END IF;
 SELECT * INTO shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_shift;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT COALESCE(SUM(amount_cents),0)::bigint INTO received FROM public.food_cash_shift_tender
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 SELECT COALESCE(SUM(amount_cents) FILTER(WHERE kind='suprimento'),0)::bigint,
   COALESCE(SUM(amount_cents) FILTER(WHERE kind='sangria'),0)::bigint INTO supplied,withdrawn
 FROM public.food_cash_shift_movement
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND shift_id=p_shift;
 expected:=shift.opening_cash_cents+received+supplied-withdrawn;
 RETURN jsonb_build_object('id',shift.id,'openingCashCents',shift.opening_cash_cents,
   'recordedCashCents',received,'supplyCents',supplied,'withdrawCents',withdrawn,
   'expectedCashCents',expected,'countedCashCents',shift.counted_cash_cents,
   'differenceCents',shift.difference_cents,'status',CASE WHEN shift.closed_at IS NULL THEN 'open' ELSE 'closed' END,
   'openedAt',shift.opened_at,'closedAt',shift.closed_at,'openedBy',shift.opened_by,'closedBy',shift.closed_by);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_shift_totals(uuid,uuid,uuid,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_cash_shift_totals(uuid,uuid,uuid,uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_cash_shift_open(
 p_tenant uuid,p_company uuid,p_branch uuid,p_opening bigint,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 old_shift public.food_cash_shift%ROWTYPE;new_id uuid;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_opening IS NULL OR p_opening NOT BETWEEN 0 AND 10000000000 OR p_key IS NULL
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(
   p_tenant::text||':'||p_company::text||':'||p_branch::text,77));
 SELECT * INTO old_shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND opened_by=actor
   AND open_request_key=p_key;
 IF FOUND THEN
   IF old_shift.opening_cash_cents<>p_opening
     THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   RETURN jsonb_build_object('id',old_shift.id,'replayed',true,
     'status',CASE WHEN old_shift.closed_at IS NULL THEN 'open' ELSE 'closed' END);
 END IF;
 IF EXISTS(SELECT 1 FROM public.food_cash_shift WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND closed_at IS NULL)
   THEN RETURN jsonb_build_object('error','already_open'); END IF;
 INSERT INTO public.food_cash_shift(tenant_id,company_id,branch_id,opened_by,open_request_key,opening_cash_cents)
 VALUES(p_tenant,p_company,p_branch,actor,p_key,p_opening) RETURNING id INTO new_id;
 RETURN jsonb_build_object('id',new_id,'replayed',false,'status','open');
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_shift_open(uuid,uuid,uuid,bigint,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_cash_shift_open(uuid,uuid,uuid,bigint,uuid)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_cash_shift_move(
 p_tenant uuid,p_company uuid,p_branch uuid,p_shift uuid,p_kind text,
 p_amount bigint,p_note text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_actor text:=NULLIF(current_setting('planora.user_id',true),'');
 shift public.food_cash_shift%ROWTYPE;prior public.food_cash_shift_movement%ROWTYPE;
 v_totals jsonb;new_id uuid;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_kind NOT IN ('suprimento','sangria') OR p_amount IS NULL
  OR p_amount NOT BETWEEN 1 AND 10000000000 OR p_key IS NULL
  OR p_note IS NULL OR length(p_note)>120 OR p_note ~ '[[:cntrl:]]'
 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO shift FROM public.food_cash_shift
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_shift FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT * INTO prior FROM public.food_cash_shift_movement m
  WHERE m.tenant_id=p_tenant AND m.company_id=p_company AND m.branch_id=p_branch
    AND m.shift_id=p_shift AND m.actor=v_actor AND m.request_key=p_key;
 IF FOUND THEN
   IF prior.kind<>p_kind OR prior.amount_cents<>p_amount OR prior.note<>p_note
    THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   RETURN jsonb_build_object('id',prior.id,'replayed',true,
     'expectedCashCents',((public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift))->>'expectedCashCents')::bigint);
 END IF;
 IF shift.closed_at IS NOT NULL THEN RETURN jsonb_build_object('error','shift_closed'); END IF;
 v_totals:=public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift);
 IF p_kind='sangria' AND (v_totals->>'expectedCashCents')::bigint<p_amount
   THEN RETURN jsonb_build_object('error','insufficient'); END IF;
 INSERT INTO public.food_cash_shift_movement(tenant_id,company_id,branch_id,shift_id,actor,
   request_key,kind,amount_cents,note)
 VALUES(p_tenant,p_company,p_branch,p_shift,v_actor,p_key,p_kind,p_amount,p_note) RETURNING id INTO new_id;
 RETURN jsonb_build_object('id',new_id,'replayed',false,
   'expectedCashCents',((public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift))->>'expectedCashCents')::bigint);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_shift_move(uuid,uuid,uuid,uuid,text,bigint,text,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_cash_shift_move(uuid,uuid,uuid,uuid,text,bigint,text,uuid)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_cash_shift_close(
 p_tenant uuid,p_company uuid,p_branch uuid,p_shift uuid,p_counted bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 shift public.food_cash_shift%ROWTYPE;v_totals jsonb;expected bigint;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_counted IS NULL OR p_counted NOT BETWEEN 0 AND 10000000000
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO shift FROM public.food_cash_shift WHERE tenant_id=p_tenant
  AND company_id=p_company AND branch_id=p_branch AND id=p_shift FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF shift.closed_at IS NOT NULL THEN
   IF shift.counted_cash_cents<>p_counted THEN RETURN jsonb_build_object('error','close_conflict'); END IF;
   RETURN jsonb_build_object('replayed',true,'totals',
     public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift));
 END IF;
 v_totals:=public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift);
 expected:=(v_totals->>'expectedCashCents')::bigint;
 UPDATE public.food_cash_shift SET closed_at=clock_timestamp(),closed_by=actor,
   counted_cash_cents=p_counted,expected_cash_cents=expected,difference_cents=p_counted-expected
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_shift;
 RETURN jsonb_build_object('replayed',false,'totals',
   public.food_cash_shift_totals(p_tenant,p_company,p_branch,p_shift));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_cash_shift_close(uuid,uuid,uuid,uuid,bigint)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_cash_shift_close(uuid,uuid,uuid,uuid,bigint)
 TO planora_runtime;
