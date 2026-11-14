import type { PoolClient } from 'pg';
import { TenantAccessError } from '../auth/tenant-context';

type FoodResource = 'table' | 'product' | 'session' | 'print' | 'company' | 'report' | 'customer' | 'stock' | 'pos' | 'delivery' | 'cash' | 'reservation' | 'events' | 'partial' | 'refund';

// Names come exclusively from the closed union below, never from the request.
const resources: Record<FoodResource, { tables: string[]; permission: string; tablesWithInsert: string[]; expectRecords: number }> = {
  table: { tables: ['food_table'], permission: 'food_table_permission', tablesWithInsert: ['food_table'], expectRecords: 2 },
  product: { tables: ['food_product'], permission: 'food_product_permission', tablesWithInsert: ['food_product'], expectRecords: 2 },
  // As tabelas de atendimento são escritas somente pelas funções; o runtime não tem INSERT.
  session: { tables: ['food_table_session', 'food_session_item', 'food_session_event', 'food_customer'], permission: 'food_table_permission', tablesWithInsert: ['food_customer'], expectRecords: 5 },
  // Comandas enviadas têm snapshot e pendência de impressão persistentes.
  print: { tables: ['food_print_job','food_print_dispatch','food_print_dispatch_event'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 4 },
  // Agregados da empresa: mesas e pagamentos, sem restrição a uma unidade.
  company: { tables: ['food_table', 'food_payment', 'food_pos_sale'], permission: 'food_table_permission', tablesWithInsert: ['food_table'], expectRecords: 4 },
  // Pedidos, financeiro e relatórios leem o histórico inteiro, somente leitura.
  report: { tables: ['food_table', 'food_table_session', 'food_session_item', 'food_session_event', 'food_payment', 'food_branch_config', 'food_pos_sale', 'food_pos_item', 'food_delivery_order', 'food_delivery_item'], permission: 'food_table_permission', tablesWithInsert: ['food_table'], expectRecords: 11 },
  // Clientes e estoque são operados por quem gerencia o atendimento na unidade.
  customer: { tables: ['food_customer'], permission: 'food_table_permission', tablesWithInsert: ['food_customer'], expectRecords: 2 },
  stock: { tables: ['food_stock_item', 'food_stock_movement', 'food_recipe_ingredient', 'food_recipe_audit', 'food_stock_auto_movement'], permission: 'food_table_permission', tablesWithInsert: ['food_stock_item'], expectRecords: 6 },
  // Delivery com dados pessoais: somente gerência e escrita SQL restrita.
  delivery: { tables: ['food_delivery_order','food_delivery_item','food_delivery_event'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 4 },
  cash: { tables: ['food_cash_shift','food_cash_shift_movement','food_cash_shift_tender'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 4 },
  reservation: { tables: ['food_reservation','food_reservation_event'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 3 },
  events: { tables: ['food_branch_event'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 2 },
  partial: { tables: ['food_session_partial_receipt','food_partial_receipt_event','food_table_session'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 4 },
  refund: { tables: ['food_payment_refund','food_payment','food_payment_split'], permission: 'food_table_permission', tablesWithInsert: [], expectRecords: 4 },
  // Vendas de balcão são gravadas somente por função SECURITY DEFINER; runtime apenas SELECT.
  pos: { tables: ['food_pos_sale', 'food_pos_item', 'food_product'], permission: 'food_table_permission', tablesWithInsert: ['food_product'], expectRecords: 4 },
};

// O modo garçom é uma atribuição EXPLÍCITA no banco, não um valor vindo do
// navegador. Um vínculo de garçom tem precedência sobre permissões gerenciais
// acidentalmente acumuladas para evitar ampliação silenciosa de privilégio.
export async function isFoodWaiter(client:PoolClient,tenantId:string,companyId:string):Promise<boolean>{
  // A atribuição é RLS/read-only para o papel runtime; revogação concurrente
  // permanece protegida pela verificação com locks em food_session_lock.
  const result=await client.query<{waiter:boolean}>(`SELECT EXISTS(
    SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=$1 AND company_id=$2
      AND user_id=NULLIF(current_setting('planora.user_id',true),'') AND role='waiter'
     ) AS waiter`,[tenantId,companyId]);
  return result.rows[0]?.waiter===true;
}

export async function requireFoodManager(client:PoolClient,tenantId:string,companyId:string,branchId:string):Promise<void>{
  if(await isFoodWaiter(client,tenantId,companyId))throw new TenantAccessError(403,'FORBIDDEN');
  // A função SECURITY DEFINER valida/segura os vínculos com lock; o runtime
  // não tem privilégios SQL UPDATE necessários para SELECT ... FOR SHARE.
  const result=await client.query<{allowed:boolean}>('SELECT public.food_lock_table_manage($1,$2,$3) AS allowed',
    [tenantId,companyId,branchId]);
  if(result.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
}

export async function checkFoodResource(client: PoolClient, tenantId: string, companyId: string, branchId: string | null, resource: FoodResource): Promise<boolean> {
  const config = resources[resource];
  const locked = [...config.tables, config.permission];
  await client.query(`LOCK TABLE ${locked.map(name => `public.${name}`).join(',')} IN ACCESS SHARE MODE NOWAIT`);
  const security = await client.query<{ safe: boolean }>(`SELECT count(*)=$3 AS safe FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND c.relrowsecurity AND c.relforcerowsecurity
      AND NOT pg_has_role(current_user,c.relowner,'MEMBER') AND has_table_privilege(current_user,c.oid,'SELECT')
      AND NOT has_table_privilege(current_user,c.oid,'UPDATE, DELETE, TRUNCATE')
      AND (c.relname=ANY($2::text[]) OR NOT has_table_privilege(current_user,c.oid,'INSERT'))`, [[...config.tables, config.permission], config.tablesWithInsert, config.expectRecords]);
  if (!security.rows[0]?.safe) throw new Error('Configuração Food insegura.');
  // Os atendentes não podem consultar agregados de faturamento, CRM, estoque ou PDV.
  // A autorização ocorre na API; esconder seções no frontend não seria suficiente.
  const waiter=await isFoodWaiter(client,tenantId,companyId);
  if (waiter && ['company','report','customer','stock','pos','delivery','cash','reservation','partial','refund'].includes(resource))
    throw new TenantAccessError(403,'FORBIDDEN');
  if (waiter && branchId!==null) {
    // Uma conta de garçom pode atender APENAS a unidade onde foi escalada,
    // mesmo quando a conta tem escopo de membro em outras filiais.
    const assigned=await client.query<{allowed:boolean}>(`SELECT EXISTS(
      SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=$1 AND company_id=$2
        AND branch_id=$3 AND user_id=NULLIF(current_setting('planora.user_id',true),'')
        AND role='waiter') AS allowed`,[tenantId,companyId,branchId]);
    if(assigned.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
  }
  if (branchId === null) {
    const enabled = await client.query<{ enabled: boolean }>('SELECT public.food_company_enabled($1,$2) AS enabled', [tenantId, companyId]);
    return enabled.rows[0]?.enabled === true;
  }
  const result = await client.query<{ allowed: boolean }>(`SELECT public.food_company_enabled($1,$2) AND EXISTS (
    SELECT 1 FROM public.branch b JOIN public.membership_branch_scope scope
      ON scope.tenant_id=b.tenant_id AND scope.company_id=b.company_id AND scope.branch_id=b.id
    WHERE b.tenant_id=$1 AND b.company_id=$2 AND b.id=$3
      AND scope.user_id=NULLIF(current_setting('planora.user_id',true),'')
  ) AS allowed`, [tenantId, companyId, branchId]);
  return result.rows[0]?.allowed === true;
}
