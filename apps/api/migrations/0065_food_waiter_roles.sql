-- Perfil operacional do garçom. A interface nunca é a barreira de segurança.
-- A atribuição requer vínculo ativo com a empresa e unidade (FK + check em runtime).
CREATE TABLE public.food_staff_assignment(
 tenant_id uuid NOT NULL,
 company_id uuid NOT NULL,
 branch_id uuid NOT NULL,
 user_id text NOT NULL,
 role text NOT NULL CHECK(role IN ('waiter')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,company_id,branch_id,user_id),
 FOREIGN KEY(tenant_id,user_id,company_id)
   REFERENCES public.membership_company_scope(tenant_id,user_id,company_id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,user_id,branch_id)
   REFERENCES public.membership_branch_scope(tenant_id,user_id,branch_id) ON DELETE CASCADE,
 FOREIGN KEY(tenant_id,company_id,branch_id)
   REFERENCES public.branch(tenant_id,company_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.food_staff_assignment ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.food_staff_assignment FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY food_staff_maintenance ON public.food_staff_assignment FOR ALL TO planora_migration
 USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY food_staff_self ON public.food_staff_assignment FOR SELECT TO planora_runtime
 USING(user_id=NULLIF(current_setting('planora.user_id',true),'')
   AND tenant_id::text IS NOT DISTINCT FROM NULLIF(current_setting('planora.tenant_id',true),'')
   AND public.food_company_enabled(tenant_id,company_id));
--> statement-breakpoint
REVOKE ALL ON public.food_staff_assignment FROM PUBLIC,planora_control,planora_worker,planora_runtime;
--> statement-breakpoint
GRANT SELECT ON public.food_staff_assignment TO planora_runtime;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.food_session_lock(p_tenant uuid, p_company uuid, p_branch uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor text := NULLIF(current_setting('planora.user_id', true), '');
BEGIN
  IF session_user <> 'planora_runtime' OR actor IS NULL
     OR p_tenant::text IS DISTINCT FROM NULLIF(current_setting('planora.tenant_id', true), '') THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant t WHERE t.id = p_tenant AND t.status = 'active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.tenant_membership m WHERE m.tenant_id = p_tenant AND m.user_id = actor AND m.status = 'active' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_company_scope s WHERE s.tenant_id = p_tenant AND s.company_id = p_company AND s.user_id = actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.branch b WHERE b.tenant_id = p_tenant AND b.company_id = p_company AND b.id = p_branch FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.membership_branch_scope s WHERE s.tenant_id = p_tenant AND s.company_id = p_company AND s.branch_id = p_branch AND s.user_id = actor FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.company_profile p WHERE p.tenant_id = p_tenant AND p.company_id = p_company AND p.ecosystem_id = 'food' FOR SHARE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Um garçom somente atende suas unidades autorizadas; um gerente continua
  -- usando a permissão preexistente de gerenciamento.
  PERFORM 1 FROM public.food_staff_assignment a
    WHERE a.tenant_id=p_tenant AND a.company_id=p_company AND a.branch_id=p_branch
      AND a.user_id=actor AND a.role='waiter' FOR SHARE NOWAIT;
  IF FOUND THEN RETURN true; END IF;
  PERFORM 1 FROM public.food_table_permission p
    WHERE p.tenant_id=p_tenant AND p.company_id=p_company AND p.branch_id=p_branch
      AND p.user_id=actor AND p.permission='manage' FOR SHARE NOWAIT;
  RETURN FOUND;
END;
$$;
--> statement-breakpoint
-- Sem KDS, operador pode confirmar entrega diretamente do item emitido na comanda.
-- Ações preparing/ready continuam compatíveis com histórico antigo, mas a UI não usa KDS.
CREATE OR REPLACE FUNCTION public.food_advance_item(
  p_tenant uuid, p_company uuid, p_branch uuid, p_table uuid, p_session uuid, p_item uuid, p_action text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item public.food_session_item%ROWTYPE; transitioned boolean := false;
BEGIN
  IF NOT public.food_session_lock(p_tenant, p_company, p_branch) THEN RETURN 'forbidden'; END IF;
  IF p_action NOT IN ('preparing', 'ready', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;
  SELECT i.* INTO item FROM public.food_session_item i
    JOIN public.food_table_session s ON s.tenant_id = i.tenant_id AND s.company_id = i.company_id AND s.branch_id = i.branch_id AND s.id = i.session_id
    WHERE i.tenant_id = p_tenant AND i.company_id = p_company AND i.branch_id = p_branch
      AND i.id = p_item AND i.session_id = p_session AND s.table_id = p_table
    FOR UPDATE OF i, s;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF p_action = 'preparing' AND item.state = 'sent' THEN
    UPDATE public.food_session_item SET state = 'preparing' WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'ready' AND item.state IN ('sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'ready', ready_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'delivered' AND item.state IN ('sent', 'preparing', 'ready') THEN
    UPDATE public.food_session_item SET state = 'delivered', ready_at = COALESCE(ready_at,clock_timestamp()), delivered_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  ELSIF p_action = 'cancelled' AND item.state IN ('draft', 'sent', 'preparing') THEN
    UPDATE public.food_session_item SET state = 'cancelled', cancelled_at = clock_timestamp() WHERE tenant_id = p_tenant AND company_id = p_company AND branch_id = p_branch AND id = p_item;
    transitioned := true;
  END IF;
  IF NOT transitioned THEN RETURN 'invalid'; END IF;
  PERFORM public.food_session_insert_event(p_tenant, p_company, p_branch, p_session,
    NULLIF(current_setting('planora.user_id', true), ''),
    CASE p_action WHEN 'preparing' THEN 'item_preparing' WHEN 'ready' THEN 'item_ready' WHEN 'delivered' THEN 'item_delivered' ELSE 'item_cancelled' END,
    jsonb_build_object('itemId', p_item));
  RETURN 'advanced';
END;
$$;
