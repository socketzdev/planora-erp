-- Serialize event sequence assignment by branch until commit. PostgreSQL IDENTITY
-- counters alone are not ordered by commit, allowing an SSE cursor to skip a
-- previously uncommitted event with a lower sequence number.
-- The advisory transaction lock is acquired BEFORE nextval/INSERT and held through
-- COMMIT or ROLLBACK. Monitor lock waits and deadlocks under high write concurrency.
CREATE OR REPLACE FUNCTION public.food_branch_event_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind text;
BEGIN
 kind:=CASE TG_TABLE_NAME
   WHEN 'food_table' THEN 'table'
   WHEN 'food_table_session' THEN 'session'
   WHEN 'food_session_event' THEN 'session'
   WHEN 'food_print_job' THEN 'print'
   WHEN 'food_print_dispatch' THEN 'print'
   WHEN 'food_product' THEN 'product'
   WHEN 'food_pos_sale' THEN 'cash'
   WHEN 'food_delivery_order' THEN 'delivery'
   WHEN 'food_cash_shift_movement' THEN 'cash'
   WHEN 'food_reservation' THEN 'reservation'
   WHEN 'food_staff_assignment' THEN 'staff'
   ELSE NULL END;
 IF kind IS NULL THEN RETURN NEW; END IF;
 -- One branch, one commit-order lane. Seed 83 is distinct from stock locks (76).
 PERFORM pg_catalog.pg_advisory_xact_lock(
   pg_catalog.hashtextextended(NEW.tenant_id::text||':'||NEW.company_id::text||':'||NEW.branch_id::text,83)
 );
 INSERT INTO public.food_branch_event(tenant_id,company_id,branch_id,kind)
 VALUES(NEW.tenant_id,NEW.company_id,NEW.branch_id,kind);
 RETURN NEW;
END;
$$;
--> statement-breakpoint
