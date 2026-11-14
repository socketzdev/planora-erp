-- Kit inicial sob demanda, jamais cria pedidos, pagamentos, usuários ou permissões.
-- Só pode ser aplicado após a ativação e por gerente com sessão legítima.
CREATE FUNCTION public.food_onboarding_seed_tables(p_tenant uuid,p_company uuid,p_branch uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');n integer;
BEGIN
 IF NOT public.planora_runtime_session_valid()
    OR NOT public.food_lock_table_manage(p_tenant,p_company,p_branch)
 THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 -- A trava da filial serializa dois cliques simultâneos na configuração inicial.
 PERFORM 1 FROM public.branch WHERE tenant_id=p_tenant AND company_id=p_company AND id=p_branch FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 SELECT count(*)::integer INTO n FROM public.food_table
 WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 IF n>0 THEN RETURN jsonb_build_object('created',0,'alreadyConfigured',true,'tableCount',n); END IF;
 INSERT INTO public.food_table(tenant_id,company_id,branch_id,name,area,capacity,created_by,request_key)
 SELECT p_tenant,p_company,p_branch,'Mesa '||lpad(i::text,2,'0'),'Salão',4,actor,gen_random_uuid()
 FROM generate_series(1,6) AS i;
 RETURN jsonb_build_object('created',6,'alreadyConfigured',false,'tableCount',6);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_onboarding_seed_tables(uuid,uuid,uuid)
 FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_onboarding_seed_tables(uuid,uuid,uuid) TO planora_runtime;
