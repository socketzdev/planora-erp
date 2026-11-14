-- Dispositivo de impressão sem sessão humana persistida. Um dispositivo ativo por filial.
-- O bearer é gerado com 256 bits pelo servidor; apenas SHA-256 fica no banco.
CREATE TABLE public.food_print_device (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 terminal_id uuid NOT NULL DEFAULT gen_random_uuid(),
 token_hash bytea NOT NULL CHECK(octet_length(token_hash)=32),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 60 AND name !~ '[[:cntrl:]]'),
 registered_by text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 enabled boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id),
 UNIQUE(token_hash),
 FOREIGN KEY(tenant_id,company_id,branch_id)
 REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_print_device ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_print_device FORCE ROW LEVEL SECURITY;
CREATE POLICY food_print_device_maintenance ON public.food_print_device
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY runtime_session_gate ON public.food_print_device AS RESTRICTIVE FOR SELECT TO planora_runtime
 USING(public.planora_runtime_session_valid());
REVOKE ALL ON public.food_print_device FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.food_print_device_admin(
 p_tenant uuid,p_company uuid,p_branch uuid,p_action text,p_token text DEFAULT NULL,p_name text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');rec public.food_print_device%ROWTYPE;
BEGIN
 IF NOT public.planora_runtime_session_valid()
   OR NOT public.food_lock_table_manage(p_tenant,p_company,p_branch)
 THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action NOT IN ('get','enroll','disable') THEN RETURN jsonb_build_object('error','invalid'); END IF;
 IF p_action='enroll' THEN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' OR p_name IS NULL
     OR length(p_name) NOT BETWEEN 1 AND 60 OR p_name~'[[:cntrl:]]'
  THEN RETURN jsonb_build_object('error','invalid'); END IF;
  INSERT INTO public.food_print_device(tenant_id,company_id,branch_id,terminal_id,token_hash,name,registered_by,enabled)
  VALUES(p_tenant,p_company,p_branch,gen_random_uuid(),sha256(convert_to(p_token,'UTF8')),p_name,actor,true)
  ON CONFLICT(tenant_id,company_id,branch_id) DO UPDATE
   SET terminal_id=gen_random_uuid(),token_hash=EXCLUDED.token_hash,name=EXCLUDED.name,
       registered_by=EXCLUDED.registered_by,enabled=true,updated_at=clock_timestamp();
 ELSIF p_action='disable' THEN
  UPDATE public.food_print_device SET enabled=false,updated_at=clock_timestamp()
  WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 END IF;
 SELECT * INTO rec FROM public.food_print_device
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 RETURN jsonb_build_object('enabled',COALESCE(rec.enabled,false),'deviceName',rec.name,
   'updatedAt',rec.updated_at,'terminalId',CASE WHEN rec.enabled THEN rec.terminal_id ELSE NULL END);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_device_admin(uuid,uuid,uuid,text,text,text)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_device_admin(uuid,uuid,uuid,text,text,text) TO planora_runtime;
--> statement-breakpoint
-- Helper privado: verifica token, empresa ativa, filiação, escopo e permissão do responsável.
-- Sem GUC de usuário/sessão e sem acesso direto à tabela para o runtime.
CREATE FUNCTION public.food_print_device_authorize(p_token text)
RETURNS public.food_print_device LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rec public.food_print_device%ROWTYPE;
BEGIN
 IF session_user<>'planora_runtime'
    OR NULLIF(current_setting('planora.user_id',true),'') IS NOT NULL
    OR p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$'
 THEN RETURN NULL; END IF;
 SELECT dev.* INTO rec FROM public.food_print_device dev
 JOIN public.tenant t ON t.id=dev.tenant_id AND t.status='active'
 JOIN public.company_profile cp ON cp.tenant_id=dev.tenant_id AND cp.company_id=dev.company_id AND cp.ecosystem_id='food'
 JOIN public.tenant_membership tm ON tm.tenant_id=dev.tenant_id AND tm.user_id=dev.registered_by AND tm.status='active'
 JOIN public.membership_company_scope cs ON cs.tenant_id=dev.tenant_id AND cs.company_id=dev.company_id AND cs.user_id=dev.registered_by
 JOIN public.membership_branch_scope bs ON bs.tenant_id=dev.tenant_id AND bs.company_id=dev.company_id
  AND bs.branch_id=dev.branch_id AND bs.user_id=dev.registered_by
 JOIN public.food_table_permission perm ON perm.tenant_id=dev.tenant_id AND perm.company_id=dev.company_id
  AND perm.branch_id=dev.branch_id AND perm.user_id=dev.registered_by AND perm.permission='manage'
 WHERE dev.enabled AND dev.token_hash=sha256(convert_to(p_token,'UTF8'))
 AND NOT EXISTS(SELECT 1 FROM public.food_staff_assignment st
    WHERE st.tenant_id=dev.tenant_id AND st.company_id=dev.company_id
      AND st.user_id=dev.registered_by AND st.role='waiter');
 RETURN rec;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_device_authorize(text)
 FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
CREATE FUNCTION public.food_print_device_next(p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE device public.food_print_device%ROWTYPE;job record;
BEGIN
 device:=public.food_print_device_authorize(p_token);
 IF device.tenant_id IS NULL THEN RETURN jsonb_build_object('error','unauthorized'); END IF;
 SELECT j.id,j.session_id,j.table_id,j.payload,j.created_at,j.created_by
 INTO job FROM public.food_print_job j
 LEFT JOIN public.food_print_dispatch d ON d.tenant_id=j.tenant_id AND d.company_id=j.company_id
  AND d.branch_id=j.branch_id AND d.job_id=j.id
 WHERE j.tenant_id=device.tenant_id AND j.company_id=device.company_id AND j.branch_id=device.branch_id
 AND j.confirmed_at IS NULL AND d.job_id IS NULL
 ORDER BY j.created_at,j.id LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('job',NULL); END IF;
 RETURN jsonb_build_object('job',jsonb_build_object('id',job.id,'sessionId',job.session_id,
  'tableId',job.table_id,'payload',job.payload,'createdAt',job.created_at,'createdBy',job.created_by));
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_device_next(text) FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_device_next(text) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_print_device_claim(p_token text,p_job uuid,p_attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE device public.food_print_device%ROWTYPE;j public.food_print_job%ROWTYPE;
BEGIN
 device:=public.food_print_device_authorize(p_token);
 IF device.tenant_id IS NULL THEN RETURN jsonb_build_object('error','unauthorized'); END IF;
 IF p_attempt IS NULL OR p_job IS NULL THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO j FROM public.food_print_job
 WHERE tenant_id=device.tenant_id AND company_id=device.company_id AND branch_id=device.branch_id
  AND id=p_job FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF j.confirmed_at IS NOT NULL THEN RETURN jsonb_build_object('error','already_confirmed'); END IF;
 IF EXISTS(SELECT 1 FROM public.food_print_dispatch d
  WHERE d.tenant_id=device.tenant_id AND d.company_id=device.company_id
   AND d.branch_id=device.branch_id AND d.job_id=p_job)
 THEN RETURN jsonb_build_object('error','already_dispatched'); END IF;
 INSERT INTO public.food_print_dispatch(tenant_id,company_id,branch_id,job_id,attempt_id,terminal_id,claimed_by)
 VALUES(device.tenant_id,device.company_id,device.branch_id,p_job,p_attempt,device.terminal_id,device.registered_by);
 INSERT INTO public.food_print_dispatch_event(tenant_id,company_id,branch_id,job_id,attempt_id,terminal_id,actor,event,note)
 VALUES(device.tenant_id,device.company_id,device.branch_id,p_job,p_attempt,device.terminal_id,device.registered_by,'claimed','headless-device');
 RETURN jsonb_build_object('state','claimed','replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_device_claim(text,uuid,uuid) FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_device_claim(text,uuid,uuid) TO planora_runtime;
--> statement-breakpoint
CREATE FUNCTION public.food_print_device_report(p_token text,p_job uuid,p_attempt uuid,p_state text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE device public.food_print_device%ROWTYPE;existing public.food_print_dispatch%ROWTYPE;
BEGIN
 device:=public.food_print_device_authorize(p_token);
 IF device.tenant_id IS NULL THEN RETURN jsonb_build_object('error','unauthorized'); END IF;
 IF p_attempt IS NULL OR p_job IS NULL OR p_state NOT IN ('unknown','sent_to_socket')
 THEN RETURN jsonb_build_object('error','invalid'); END IF;
 SELECT * INTO existing FROM public.food_print_dispatch d
 WHERE d.tenant_id=device.tenant_id AND d.company_id=device.company_id AND d.branch_id=device.branch_id
  AND d.job_id=p_job FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF existing.attempt_id<>p_attempt OR existing.terminal_id<>device.terminal_id
 THEN RETURN jsonb_build_object('error','attempt_conflict'); END IF;
 IF existing.status=p_state THEN RETURN jsonb_build_object('state',p_state,'replayed',true); END IF;
 IF existing.status<>'claimed' THEN RETURN jsonb_build_object('error','state_conflict'); END IF;
 UPDATE public.food_print_dispatch SET status=p_state,reported_at=clock_timestamp()
 WHERE tenant_id=device.tenant_id AND company_id=device.company_id AND branch_id=device.branch_id AND job_id=p_job;
 INSERT INTO public.food_print_dispatch_event(tenant_id,company_id,branch_id,job_id,attempt_id,terminal_id,actor,event,note)
 VALUES(device.tenant_id,device.company_id,device.branch_id,p_job,p_attempt,device.terminal_id,device.registered_by,p_state,'headless-device');
 RETURN jsonb_build_object('state',p_state,'replayed',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_print_device_report(text,uuid,uuid,text) FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_print_device_report(text,uuid,uuid,text) TO planora_runtime;
