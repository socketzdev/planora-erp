import type { PoolClient } from 'pg';

type FoodResource = 'table' | 'product';

export async function checkFoodResource(client: PoolClient, tenantId: string, companyId: string, branchId: string, resource: FoodResource): Promise<boolean> {
  const table = resource === 'table' ? 'food_table' : 'food_product';
  const permission = resource === 'table' ? 'food_table_permission' : 'food_product_permission';
  // Names come exclusively from the closed union above, never from the request.
  await client.query(`LOCK TABLE public.${table},public.${permission} IN ACCESS SHARE MODE NOWAIT`);
  const security = await client.query<{ safe: boolean }>(`SELECT count(*)=2 AS safe FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND c.relrowsecurity AND c.relforcerowsecurity
      AND NOT pg_has_role(current_user,c.relowner,'MEMBER') AND has_table_privilege(current_user,c.oid,'SELECT')
      AND NOT has_table_privilege(current_user,c.oid,'UPDATE, DELETE, TRUNCATE')
      AND (c.relname=$2 OR NOT has_table_privilege(current_user,c.oid,'INSERT'))`, [[table, permission], table]);
  if (!security.rows[0]?.safe) throw new Error('Configuração Food insegura.');
  const result = await client.query<{ allowed: boolean }>('SELECT public.food_company_enabled($1,$2) AND EXISTS (SELECT 1 FROM public.branch WHERE tenant_id=$1 AND company_id=$2 AND id=$3) AS allowed', [tenantId, companyId, branchId]);
  return result.rows[0]?.allowed === true;
}
