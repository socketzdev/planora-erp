-- Preserve the strict worker role guard and explicitly allow only the bounded SSE cleanup function.
CREATE OR REPLACE FUNCTION public.provision_worker_safe() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user <> 'planora_worker' OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles member WHERE pg_has_role(session_user,member.oid,'MEMBER') AND (
      member.rolname<>session_user OR member.rolsuper OR member.rolbypassrls OR member.rolcreatedb OR member.rolcreaterole OR member.rolreplication
      OR EXISTS (SELECT 1 FROM pg_catalog.pg_namespace ns WHERE left(ns.nspname,3)<>'pg_' AND ns.nspname<>'information_schema' AND has_schema_privilege(member.oid,ns.oid,'CREATE'))
      OR EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f')
          AND (has_table_privilege(member.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(member.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
    )
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND c.relkind='S' AND has_sequence_privilege(session_user,c.oid,'USAGE,SELECT,UPDATE')
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE left(n.nspname,3)<>'pg_' AND n.nspname<>'information_schema' AND p.prosecdef AND has_function_privilege(session_user,p.oid,'EXECUTE')
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid,to_regprocedure('public.food_prune_branch_events(timestamptz,integer)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_catalog.pg_roles grantee ON grantee.oid=a.grantee
      WHERE grantee.rolname=session_user AND a.privilege_type='EXECUTE'
        AND NOT (p.oid=ANY(array_remove(ARRAY[to_regprocedure('public.provision_claim(uuid)')::oid,to_regprocedure('public.provision_validate(uuid,uuid)')::oid,to_regprocedure('public.food_prune_branch_events(timestamptz,integer)')::oid],NULL)))
  ) OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='pg_catalog' AND p.proname=ANY(ARRAY['pg_read_file','pg_read_binary_file','pg_ls_dir','pg_stat_file','pg_ls_logdir','pg_ls_waldir','pg_ls_tmpdir','pg_ls_logicalmapdir','pg_ls_logicalsnapdir','pg_ls_replslotdir','lo_import','lo_export','pg_reload_conf','pg_rotate_logfile'])
        AND has_function_privilege(session_user,p.oid,'EXECUTE')
  ) THEN RAISE EXCEPTION 'worker role unsafe' USING ERRCODE='42501'; END IF;
END;
$$;
--> statement-breakpoint
