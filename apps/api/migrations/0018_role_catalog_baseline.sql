INSERT INTO public.platform_access_audit (subject_user_id, event, role_id, actor_db_role, reason, details)
SELECT NULL, 'role_baseline_recorded', id, session_user,
       'Registro inicial do catálogo existente; não representa o ator original.',
       jsonb_build_object('name', name, 'recovery_only', recovery_only)
FROM public.platform_role;
--> statement-breakpoint
INSERT INTO public.platform_access_audit (subject_user_id, event, permission_code, actor_db_role, reason, details)
SELECT NULL, 'permission_definition_baseline_recorded', code, session_user,
       'Registro inicial do catálogo existente; não representa o ator original.',
       jsonb_build_object('description', description)
FROM public.platform_permission;
