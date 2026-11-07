-- Earlier migrations can establish a transaction snapshot before this one.
-- Only READ COMMITTED guarantees a fresh snapshot after the locks are acquired.
DO $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'The access snapshot requires READ COMMITTED; retry migrations with that isolation level'
      USING ERRCODE = '0A000';
  END IF;
END;
$$;
--> statement-breakpoint
-- The migrator runs the whole migration in one transaction. These locks exclude
-- concurrent security writes until every row of the snapshot has been saved.
-- NOWAIT avoids deadlocks with writers that acquire these tables in other orders;
-- if a write is already in progress, the migration rolls back and can be retried.
LOCK TABLE public.platform_administrator, public.platform_role, public.platform_permission,
  public.platform_role_permission, public.platform_administrator_role IN SHARE MODE NOWAIT;
--> statement-breakpoint
DO $$
DECLARE
  snapshot_id uuid := gen_random_uuid();
  snapshot_reason text := 'Fotografia consistente da migração; não identifica o ator original.';
BEGIN
  INSERT INTO public.platform_access_audit (event, actor_db_role, reason, details)
  VALUES ('access_snapshot_recorded', session_user, snapshot_reason,
          jsonb_build_object('snapshot_id', snapshot_id));

  INSERT INTO public.platform_access_audit (subject_user_id, event, actor_db_role, reason, details)
  SELECT user_id, 'access_snapshot_administrator', session_user, snapshot_reason,
         jsonb_build_object('snapshot_id', snapshot_id, 'enabled', enabled, 'created_at', created_at)
  FROM public.platform_administrator;

  INSERT INTO public.platform_access_audit (event, role_id, actor_db_role, reason, details)
  SELECT 'access_snapshot_role', id, session_user, snapshot_reason,
         jsonb_build_object('snapshot_id', snapshot_id, 'name', name, 'recovery_only', recovery_only)
  FROM public.platform_role;

  INSERT INTO public.platform_access_audit (event, permission_code, actor_db_role, reason, details)
  SELECT 'access_snapshot_permission', code, session_user, snapshot_reason,
         jsonb_build_object('snapshot_id', snapshot_id, 'description', description)
  FROM public.platform_permission;

  INSERT INTO public.platform_access_audit (event, role_id, permission_code, actor_db_role, reason, details)
  SELECT 'access_snapshot_role_permission', role_id, permission_code, session_user, snapshot_reason,
         jsonb_build_object('snapshot_id', snapshot_id)
  FROM public.platform_role_permission;

  INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason, details)
  SELECT user_id, 'access_snapshot_assignment', role_id, session_user, snapshot_reason,
         jsonb_build_object('snapshot_id', snapshot_id, 'assigned_at', assigned_at)
  FROM public.platform_administrator_role;
END;
$$;
