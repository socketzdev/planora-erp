-- A runtime connection cannot authorize itself by changing planora.user_id / planora.tenant_id.
-- Bind the claim to an active Better Auth session ID, which planora_runtime cannot
-- SELECT or enumerate after migration 0089. The identity writer owns session creation.
-- This reduces exposure if only SQL access/planora_runtime DB credentials are compromised.
-- It does not defend against full API process compromise or disclosure of valid session IDs.
CREATE FUNCTION public.planora_runtime_session_valid()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $$
  SELECT session_user='planora_runtime'
    AND NULLIF(current_setting('planora.user_id',true),'') IS NOT NULL
    AND NULLIF(current_setting('planora.session_id',true),'') IS NOT NULL
    AND EXISTS(
      SELECT 1 FROM public.session s
      JOIN public."user" u ON u.id=s."userId"
      WHERE s.id=NULLIF(current_setting('planora.session_id',true),'')
        AND s."userId"=NULLIF(current_setting('planora.user_id',true),'')
        AND s."expiresAt">statement_timestamp()
    );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.planora_runtime_session_valid()
FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.planora_runtime_session_valid() TO planora_runtime;
--> statement-breakpoint
-- RESTRICTIVE policies are ANDed with existing tenant/membership/branch scope policies.
-- A forged GUC alone no longer allows SELECT of these foundational authorization tables.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tenant','tenant_membership','company','branch',
    'membership_company_scope','membership_branch_scope'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY runtime_session_gate ON public.%I AS RESTRICTIVE FOR SELECT TO planora_runtime USING (public.planora_runtime_session_valid())',
      table_name
    );
  END LOOP;
END;
$$;
--> statement-breakpoint
-- Apply the same session gate to tenant-facing Food RLS tables (including future
-- additions already present at migration time), without granting any new SELECT.
-- Worker, control, identity and migration roles are unaffected by TO runtime.
DO $$
DECLARE table_name text;
BEGIN
  FOR table_name IN
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p')
      AND c.relrowsecurity
      AND (left(c.relname,5)='food_' OR c.relname='company_profile')
  LOOP
    EXECUTE format(
      'CREATE POLICY runtime_session_gate ON public.%I AS RESTRICTIVE FOR SELECT TO planora_runtime USING (public.planora_runtime_session_valid())',
      table_name
    );
  END LOOP;
END;
$$;
