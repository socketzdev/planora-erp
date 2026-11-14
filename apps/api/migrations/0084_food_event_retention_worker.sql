-- Dedicated provisioning worker may prune only old, bounded SSE events.
-- The worker does not receive table DELETE, only EXECUTE on this constrained function.
CREATE OR REPLACE FUNCTION public.food_prune_branch_events(p_before timestamptz,p_limit integer DEFAULT 10000)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE deleted integer;
BEGIN
 IF session_user NOT IN ('planora_migration','planora_worker')
    OR p_before IS NULL OR p_before>clock_timestamp()-interval '14 days'
    OR p_limit NOT BETWEEN 1 AND 10000
 THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 WITH candidates AS (SELECT seq FROM public.food_branch_event
   WHERE created_at<p_before ORDER BY seq LIMIT p_limit FOR UPDATE SKIP LOCKED)
 DELETE FROM public.food_branch_event e USING candidates c WHERE e.seq=c.seq;
 GET DIAGNOSTICS deleted=ROW_COUNT;
 RETURN deleted;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_prune_branch_events(timestamptz,integer)
 FROM PUBLIC,planora_runtime,planora_control;
GRANT EXECUTE ON FUNCTION public.food_prune_branch_events(timestamptz,integer)
 TO planora_worker;
