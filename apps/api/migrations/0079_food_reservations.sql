-- Reservas manuais com horário de mesa, idempotência e histórico de decisões.
-- Nunca cria cobrança, sessão de mesa ou bloqueio automático de atendimento.
CREATE TABLE public.food_reservation (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),table_id uuid NOT NULL,
 customer_name text NOT NULL CHECK(length(btrim(customer_name)) BETWEEN 1 AND 100 AND customer_name !~ '[[:cntrl:]]'),
 phone text NOT NULL DEFAULT '' CHECK(phone='' OR phone ~ '^[0-9]{8,13}$'),
 party_size integer NOT NULL CHECK(party_size BETWEEN 1 AND 30),
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=240 AND notes !~ '[[:cntrl:]]'),
 status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled','completed')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 1000000),
 created_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_by text REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_key uuid NOT NULL,
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 UNIQUE(tenant_id,company_id,branch_id,created_by,request_key),
 FOREIGN KEY(tenant_id,company_id,branch_id,table_id)
   REFERENCES public.food_table(tenant_id,company_id,branch_id,id) ON DELETE CASCADE,
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '8 hours')
);
--> statement-breakpoint
CREATE INDEX food_reservation_branch_date_idx ON public.food_reservation
 (tenant_id,company_id,branch_id,starts_at,id);
CREATE INDEX food_reservation_table_conflict_idx ON public.food_reservation
 (tenant_id,company_id,branch_id,table_id,starts_at,ends_at)
 WHERE status='booked';
--> statement-breakpoint
CREATE TABLE public.food_reservation_event (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),reservation_id uuid NOT NULL,
 actor text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('booked','rescheduled','cancelled','completed')),
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,id),
 FOREIGN KEY(tenant_id,company_id,branch_id,reservation_id)
   REFERENCES public.food_reservation(tenant_id,company_id,branch_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX food_reservation_event_history_idx ON public.food_reservation_event
 (tenant_id,company_id,branch_id,reservation_id,at);
--> statement-breakpoint
ALTER TABLE public.food_reservation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_reservation FORCE ROW LEVEL SECURITY;
ALTER TABLE public.food_reservation_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_reservation_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_reservation_migration ON public.food_reservation
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY food_reservation_event_migration ON public.food_reservation_event
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE FUNCTION public.food_reservation_read_allowed(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.food_financial_manager_only(p_tenant,p_company,p_branch);
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reservation_read_allowed(uuid,uuid,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reservation_read_allowed(uuid,uuid,uuid)
 TO planora_runtime;
--> statement-breakpoint
CREATE POLICY food_reservation_read ON public.food_reservation FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
   AND public.food_reservation_read_allowed(tenant_id,company_id,branch_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
     WHERE m.tenant_id=food_reservation.tenant_id
      AND m.company_id=food_reservation.company_id
      AND m.branch_id=food_reservation.branch_id
      AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
CREATE POLICY food_reservation_event_read ON public.food_reservation_event FOR SELECT TO planora_runtime
 USING(public.food_company_enabled(tenant_id,company_id)
   AND public.food_reservation_read_allowed(tenant_id,company_id,branch_id)
   AND EXISTS(SELECT 1 FROM public.membership_branch_scope m
     WHERE m.tenant_id=food_reservation_event.tenant_id
      AND m.company_id=food_reservation_event.company_id
      AND m.branch_id=food_reservation_event.branch_id
      AND m.user_id=NULLIF(current_setting('planora.user_id',true),'')));
--> statement-breakpoint
REVOKE ALL ON public.food_reservation,public.food_reservation_event
 FROM PUBLIC,planora_runtime,planora_control,planora_worker;
GRANT SELECT ON public.food_reservation,public.food_reservation_event TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_reservation_create(
 p_tenant uuid,p_company uuid,p_branch uuid,p_table uuid,
 p_name text,p_phone text,p_party integer,p_start timestamptz,p_end timestamptz,
 p_notes text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 older public.food_reservation%ROWTYPE;table_row public.food_table%ROWTYPE;new_id uuid;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100 OR p_name ~ '[[:cntrl:]]'
   OR p_phone IS NULL OR (p_phone<>'' AND p_phone !~ '^[0-9]{8,13}$')
   OR p_party IS NULL OR p_party NOT BETWEEN 1 AND 30
   OR p_start IS NULL OR p_end IS NULL OR p_end<=p_start OR p_end>p_start+interval '8 hours'
   OR p_notes IS NULL OR length(p_notes)>240 OR p_notes ~ '[[:cntrl:]]'
   OR p_key IS NULL THEN RETURN jsonb_build_object('error','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(
   p_tenant::text||':'||p_company::text||':'||p_branch::text,82));
 SELECT * INTO older FROM public.food_reservation WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND created_by=actor AND request_key=p_key FOR UPDATE;
 IF FOUND THEN
   IF older.table_id<>p_table OR older.customer_name<>p_name OR older.phone<>p_phone
     OR older.party_size<>p_party OR older.starts_at<>p_start OR older.ends_at<>p_end
     OR older.notes<>p_notes THEN RETURN jsonb_build_object('error','idempotency_conflict'); END IF;
   RETURN jsonb_build_object('id',older.id,'status',older.status,'revision',older.revision,'replayed',true);
 END IF;
 IF p_start<clock_timestamp()-interval '5 minutes'
   OR p_start>clock_timestamp()+interval '366 days'
   THEN RETURN jsonb_build_object('error','invalid_time'); END IF;
 SELECT * INTO table_row FROM public.food_table t WHERE t.tenant_id=p_tenant
   AND t.company_id=p_company AND t.branch_id=p_branch AND t.id=p_table FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','table_not_found'); END IF;
 IF table_row.capacity IS NOT NULL AND p_party>table_row.capacity
   THEN RETURN jsonb_build_object('error','capacity_exceeded'); END IF;
 IF EXISTS(SELECT 1 FROM public.food_reservation r
   WHERE r.tenant_id=p_tenant AND r.company_id=p_company AND r.branch_id=p_branch
     AND r.table_id=p_table AND r.status='booked'
     AND r.starts_at<p_end AND r.ends_at>p_start)
   THEN RETURN jsonb_build_object('error','time_conflict'); END IF;
 INSERT INTO public.food_reservation(tenant_id,company_id,branch_id,table_id,
   customer_name,phone,party_size,starts_at,ends_at,notes,created_by,updated_by,request_key)
 VALUES(p_tenant,p_company,p_branch,p_table,p_name,p_phone,p_party,p_start,p_end,p_notes,actor,actor,p_key)
 RETURNING id INTO new_id;
 INSERT INTO public.food_reservation_event(tenant_id,company_id,branch_id,reservation_id,actor,kind)
 VALUES(p_tenant,p_company,p_branch,new_id,actor,'booked');
 RETURN jsonb_build_object('id',new_id,'status','booked','revision',1,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reservation_create(uuid,uuid,uuid,uuid,text,text,integer,timestamptz,timestamptz,text,uuid)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reservation_create(uuid,uuid,uuid,uuid,text,text,integer,timestamptz,timestamptz,text,uuid)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_reservation_reschedule(
 p_tenant uuid,p_company uuid,p_branch uuid,p_reservation uuid,p_table uuid,
 p_start timestamptz,p_end timestamptz,p_revision integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 current_row public.food_reservation%ROWTYPE;table_row public.food_table%ROWTYPE;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_revision IS NULL OR p_revision<1 OR p_start IS NULL OR p_end IS NULL
   OR p_end<=p_start OR p_end>p_start+interval '8 hours'
   OR p_start<clock_timestamp()-interval '5 minutes'
   OR p_start>clock_timestamp()+interval '366 days'
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(
   p_tenant::text||':'||p_company::text||':'||p_branch::text,82));
 SELECT * INTO current_row FROM public.food_reservation WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_reservation FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF current_row.status<>'booked' THEN RETURN jsonb_build_object('error','status_conflict'); END IF;
 IF current_row.table_id=p_table AND current_row.starts_at=p_start AND current_row.ends_at=p_end
   THEN RETURN jsonb_build_object('status',current_row.status,'revision',current_row.revision,'replayed',true); END IF;
 IF current_row.revision<>p_revision THEN RETURN jsonb_build_object('error','revision_conflict'); END IF;
 SELECT * INTO table_row FROM public.food_table t WHERE t.tenant_id=p_tenant
   AND t.company_id=p_company AND t.branch_id=p_branch AND t.id=p_table FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','table_not_found'); END IF;
 IF table_row.capacity IS NOT NULL AND current_row.party_size>table_row.capacity
   THEN RETURN jsonb_build_object('error','capacity_exceeded'); END IF;
 IF EXISTS(SELECT 1 FROM public.food_reservation r WHERE r.tenant_id=p_tenant
  AND r.company_id=p_company AND r.branch_id=p_branch AND r.id<>p_reservation
  AND r.table_id=p_table AND r.status='booked'
  AND r.starts_at<p_end AND r.ends_at>p_start)
   THEN RETURN jsonb_build_object('error','time_conflict'); END IF;
 UPDATE public.food_reservation SET table_id=p_table,starts_at=p_start,ends_at=p_end,
   revision=revision+1,updated_at=clock_timestamp(),updated_by=actor
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_reservation;
 INSERT INTO public.food_reservation_event(tenant_id,company_id,branch_id,reservation_id,actor,kind,details)
 VALUES(p_tenant,p_company,p_branch,p_reservation,actor,'rescheduled',
  jsonb_build_object('from',current_row.starts_at,'to',p_start,
   'oldTable',current_row.table_id,'newTable',p_table));
 RETURN jsonb_build_object('status','booked','revision',current_row.revision+1,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reservation_reschedule(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,integer)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reservation_reschedule(uuid,uuid,uuid,uuid,uuid,timestamptz,timestamptz,integer)
 TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_reservation_transition(
 p_tenant uuid,p_company uuid,p_branch uuid,p_reservation uuid,p_next text,p_revision integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 current_row public.food_reservation%ROWTYPE;
BEGIN
 IF NOT public.food_financial_manager_only(p_tenant,p_company,p_branch)
   THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_next NOT IN ('cancelled','completed') OR p_revision IS NULL OR p_revision<1
   THEN RETURN jsonb_build_object('error','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(
   p_tenant::text||':'||p_company::text||':'||p_branch::text,82));
 SELECT * INTO current_row FROM public.food_reservation WHERE tenant_id=p_tenant
   AND company_id=p_company AND branch_id=p_branch AND id=p_reservation FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF current_row.status=p_next
   THEN RETURN jsonb_build_object('status',p_next,'revision',current_row.revision,'replayed',true); END IF;
 IF current_row.status<>'booked' THEN RETURN jsonb_build_object('error','status_conflict'); END IF;
 IF current_row.revision<>p_revision THEN RETURN jsonb_build_object('error','revision_conflict'); END IF;
 UPDATE public.food_reservation SET status=p_next,revision=revision+1,
   updated_at=clock_timestamp(),updated_by=actor
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch AND id=p_reservation;
 INSERT INTO public.food_reservation_event(tenant_id,company_id,branch_id,reservation_id,actor,kind)
 VALUES(p_tenant,p_company,p_branch,p_reservation,actor,p_next);
 RETURN jsonb_build_object('status',p_next,'revision',current_row.revision+1,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_reservation_transition(uuid,uuid,uuid,uuid,text,integer)
 FROM PUBLIC,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_reservation_transition(uuid,uuid,uuid,uuid,text,integer)
 TO planora_runtime;
