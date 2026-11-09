-- O runtime Food não lê company_profile; só precisa do fuso da empresa para
-- calcular "hoje" nos indicadores. A função expõe apenas o fuso, com fallback
-- quando o valor não é um nome IANA válido, e nada de dados cadastrais.
CREATE FUNCTION public.food_company_timezone(p_tenant uuid, p_company uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT COALESCE((
    SELECT p.timezone FROM public.company_profile p
    WHERE p.tenant_id = p_tenant AND p.company_id = p_company
      AND p.timezone IN (SELECT name FROM pg_catalog.pg_timezone_names)
  ), 'America/Sao_Paulo');
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.food_company_timezone(uuid, uuid) FROM PUBLIC, planora_control, planora_worker;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.food_company_timezone(uuid, uuid) TO planora_runtime;
