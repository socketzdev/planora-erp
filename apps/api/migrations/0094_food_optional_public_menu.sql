-- Public cardápio por UNIDADE. A exposição nasce desabilitada e nunca permite pedidos.
CREATE TABLE public.food_public_menu (
 tenant_id uuid NOT NULL,company_id uuid NOT NULL,branch_id uuid NOT NULL,
 public_id uuid NOT NULL DEFAULT gen_random_uuid(),
 enabled boolean NOT NULL DEFAULT false,
 updated_by text REFERENCES public."user"(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id),UNIQUE(public_id),
 FOREIGN KEY(tenant_id,company_id,branch_id)
 REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_public_menu ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_public_menu FORCE ROW LEVEL SECURITY;
CREATE POLICY food_public_menu_maintenance ON public.food_public_menu
 FOR ALL TO planora_migration USING(true) WITH CHECK(true);
CREATE POLICY runtime_session_gate ON public.food_public_menu AS RESTRICTIVE FOR SELECT TO planora_runtime
 USING(public.planora_runtime_session_valid());
REVOKE ALL ON public.food_public_menu FROM PUBLIC,planora_runtime,planora_identity,planora_control,planora_worker;
--> statement-breakpoint
-- O gerente autenticado controla publicação e revogação. Nenhuma tabela é exposta ao runtime.
CREATE FUNCTION public.food_public_menu_admin(p_tenant uuid,p_company uuid,p_branch uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text:=NULLIF(current_setting('planora.user_id',true),'');
 rec public.food_public_menu%ROWTYPE;
BEGIN
 IF NOT public.planora_runtime_session_valid()
    OR NOT public.food_lock_product_manage(p_tenant,p_company,p_branch)
 THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF p_action NOT IN ('get','enable','disable','rotate') THEN RETURN jsonb_build_object('error','invalid'); END IF;
 IF p_action='enable' THEN
   INSERT INTO public.food_public_menu(tenant_id,company_id,branch_id,enabled,updated_by)
   VALUES(p_tenant,p_company,p_branch,true,actor)
   ON CONFLICT(tenant_id,company_id,branch_id) DO UPDATE
     SET enabled=true,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp();
 ELSIF p_action='disable' THEN
   UPDATE public.food_public_menu SET enabled=false,updated_by=actor,updated_at=clock_timestamp()
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 ELSIF p_action='rotate' THEN
   UPDATE public.food_public_menu SET public_id=gen_random_uuid(),updated_by=actor,updated_at=clock_timestamp()
   WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 END IF;
 SELECT * INTO rec FROM public.food_public_menu WHERE tenant_id=p_tenant AND company_id=p_company AND branch_id=p_branch;
 RETURN jsonb_build_object('enabled',COALESCE(rec.enabled,false),
   'publicId',CASE WHEN rec.enabled THEN rec.public_id ELSE NULL END,
   'updatedAt',rec.updated_at,'readOnly',true);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_public_menu_admin(uuid,uuid,uuid,text) FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_public_menu_admin(uuid,uuid,uuid,text) TO planora_runtime;
--> statement-breakpoint
-- Esta função é o único acesso público: catálogo limitado, sem usuário/estoque/custos/comandas.
CREATE FUNCTION public.food_public_menu_read(p_public uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rec record;items jsonb;
BEGIN
 IF session_user<>'planora_runtime' OR p_public IS NULL THEN RETURN NULL; END IF;
 SELECT m.tenant_id,m.company_id,m.branch_id,c.name AS company_name,b.name AS branch_name
   INTO rec FROM public.food_public_menu m
   JOIN public.tenant t ON t.id=m.tenant_id AND t.status='active'
   JOIN public.company c ON c.tenant_id=m.tenant_id AND c.id=m.company_id
   JOIN public.company_profile cp ON cp.tenant_id=m.tenant_id AND cp.company_id=m.company_id AND cp.ecosystem_id='food'
   JOIN public.branch b ON b.tenant_id=m.tenant_id AND b.company_id=m.company_id AND b.id=m.branch_id
   WHERE m.public_id=p_public AND m.enabled=true;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('name',p.name,'description',p.description,
   'category',p.category,'priceCents',p.price_cents) ORDER BY p.category,p.name),'[]'::jsonb)
 INTO items FROM (
   SELECT name,description,category,price_cents FROM public.food_product
   WHERE tenant_id=rec.tenant_id AND company_id=rec.company_id AND branch_id=rec.branch_id
   ORDER BY category,name LIMIT 200
 ) p;
 RETURN jsonb_build_object('companyName',rec.company_name,'branchName',rec.branch_name,
   'products',items,'orderingEnabled',false);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_public_menu_read(uuid) FROM PUBLIC,planora_identity,planora_control,planora_worker;
GRANT EXECUTE ON FUNCTION public.food_public_menu_read(uuid) TO planora_runtime;
