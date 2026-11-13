import type { PoolClient } from 'pg';
import { TenantAccessError } from '../auth/tenant-context';
import { checkFoodResource, isFoodWaiter, requireFoodManager } from '../food/access';

export type AIScope={tenantId:string;companyId:string;branchId:string};
export type FoodAIView={role:'waiter'|'manager';snapshot:Record<string,unknown>};

export async function authorizeFoodAI(client:PoolClient,scope:AIScope):Promise<'waiter'|'manager'>{
  const {tenantId,companyId,branchId}=scope;
  if(!await checkFoodResource(client,tenantId,companyId,branchId,'table'))
    throw new TenantAccessError(404,'NOT_FOUND');
  const waiter=await isFoodWaiter(client,tenantId,companyId);
  if(waiter){
    // Mesmo limite transacional usado para operações reais de mesa.
    const allowed=await client.query<{allowed:boolean}>('SELECT public.food_session_lock($1,$2,$3) AS allowed',
      [tenantId,companyId,branchId]);
    if(allowed.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
    return 'waiter';
  }
  await requireFoodManager(client,tenantId,companyId,branchId);
  return 'manager';
}

export async function readFoodAIContext(client:PoolClient,scope:AIScope,role:'waiter'|'manager'):Promise<Record<string,unknown>>{
  const {tenantId,companyId,branchId}=scope;
  const params=[tenantId,companyId,branchId];
  // Somente dados autorizados desta unidade, sem nome/telefone de clientes,
  // IDs de usuário, e-mails, comprovantes, notas ou textos privados.
  const company=(await client.query<{name:string}>(
    'SELECT name FROM public.company WHERE tenant_id=$1 AND id=$2',[tenantId,companyId])).rows[0];
  const branch=(await client.query<{name:string}>(
    'SELECT name FROM public.branch WHERE tenant_id=$1 AND company_id=$2 AND id=$3',params)).rows[0];
  if(!company||!branch)throw new TenantAccessError(404,'NOT_FOUND');
  const tableTotals=(await client.query<{status:string;count:number}>(
    'SELECT status,count(*)::integer AS count FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 GROUP BY status',params)).rows;
  const tables=(await client.query<{name:string;area:string;status:string}>(
    'SELECT name,area,status FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 ORDER BY name,id LIMIT 30',params)).rows;
  const products=(await client.query<{name:string;category:string;priceCents:number}>(
    'SELECT name,category,price_cents AS "priceCents" FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 ORDER BY name,id LIMIT 35',params)).rows;
  const date=(await client.query<{asOf:Date}>('SELECT clock_timestamp() AS "asOf"')).rows[0]?.asOf;
  const result:Record<string,unknown>={
    asOf:date??null,timezone:'America/Sao_Paulo',
    company:company.name,branch:branch.name,permission:role,
    sampleLimits:{tables:30,products:35,stock:15},
    tableTotals,tables,products,
    financialFacts:'Não há cobrança automática, nem verificação bancária, e a unidade pode ter dados não incluídos no recorte.'
  };
  if(role==='manager'){
    if(!await checkFoodResource(client,tenantId,companyId,branchId,'report'))
      throw new TenantAccessError(403,'FORBIDDEN');
    if(!await checkFoodResource(client,tenantId,companyId,branchId,'stock'))
      throw new TenantAccessError(403,'FORBIDDEN');
    const finance=(await client.query<{revenueCents:string;orders:string}>(
      `SELECT COALESCE(SUM(q.amount_cents),0)::text AS "revenueCents",count(*)::text AS orders
        FROM (
          SELECT p.amount_cents FROM public.food_payment p
          WHERE p.tenant_id=$1 AND p.company_id=$2 AND p.branch_id=$3
            AND p.created_at >= (date_trunc('day',clock_timestamp() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
          UNION ALL
          SELECT pos.amount_cents FROM public.food_pos_sale pos
          WHERE pos.tenant_id=$1 AND pos.company_id=$2 AND pos.branch_id=$3
            AND pos.created_at >= (date_trunc('day',clock_timestamp() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
        ) q`,params)).rows[0];
    const lowStock=(await client.query<{name:string;unit:string;quantity:string;minQuantity:string}>(
      `SELECT name,unit,quantity::text AS quantity,min_quantity::text AS "minQuantity"
        FROM public.food_stock_item WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
          AND quantity <= min_quantity ORDER BY name,id LIMIT 15`,params)).rows;
    result.todayManualRegistered=finance??{revenueCents:'0',orders:'0'};
    result.lowStock=lowStock;
  }
  return result;
}
