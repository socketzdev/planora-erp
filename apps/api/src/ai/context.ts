import type {PoolClient} from 'pg';
import {TenantAccessError} from '../auth/tenant-context';
import {checkFoodResource,isFoodWaiter,requireFoodManager} from '../food/access';
import type {AIScope as Scope} from './types';
import type {CapabilityPlan,FoodCapability,FoodRole} from './skills';

export type AIScope=Scope;

export async function authorizeFoodAI(client:PoolClient,scope:AIScope):Promise<FoodRole>{
  const {tenantId,companyId,branchId}=scope;
  if(!await checkFoodResource(client,tenantId,companyId,branchId,'table'))
    throw new TenantAccessError(404,'NOT_FOUND');
  const waiter=await isFoodWaiter(client,tenantId,companyId);
  if(waiter){
    const locked=await client.query<{allowed:boolean}>(
      'SELECT public.food_session_lock($1,$2,$3) AS allowed',
      [tenantId,companyId,branchId]);
    if(locked.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
    return 'waiter';
  }
  await requireFoodManager(client,tenantId,companyId,branchId);
  return 'manager';
}

export async function readFoodAIContext(
  client:PoolClient,scope:AIScope,role:FoodRole,plan:CapabilityPlan
):Promise<{snapshot:Record<string,unknown>;evidence:string[]}>{
  if(plan.domain!=='food'||!plan.readOnly||!plan.capabilities.length)
    throw new TenantAccessError(403,'AI_CAPABILITY_FORBIDDEN');
  const ids=plan.capabilities.map(c=>c.id);
  const {tenantId,companyId,branchId}=scope;
  const p=[tenantId,companyId,branchId];
  const company=(await client.query<{name:string}>(
    'SELECT name FROM public.company WHERE tenant_id=$1 AND id=$2',
    [tenantId,companyId])).rows[0];
  const branch=(await client.query<{name:string}>(
    'SELECT name FROM public.branch WHERE tenant_id=$1 AND company_id=$2 AND id=$3',p)).rows[0];
  if(!company||!branch)throw new TenantAccessError(404,'NOT_FOUND');
  const date=(await client.query<{asOf:Date}>(
    'SELECT clock_timestamp() AS "asOf"')).rows[0]?.asOf;
  const snapshot:Record<string,unknown>={
    asOf:date??null,company:company.name,branch:branch.name,permission:role,
    coverage:'Somente as capacidades autorizadas consultadas; listas são amostras.',
    noAutomaticPayments:true
  };
  const evidence:string[]=[];
  for(const id of ids as FoodCapability[]){
    if(id==='food.tables.summary'){
      const counts=(await client.query<{status:string;count:number}>(
        `SELECT status,count(*)::int AS count FROM public.food_table
         WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 GROUP BY status`,p)).rows;
      const tables=(await client.query<{name:string;area:string;status:string}>(
        `SELECT left(name,80) AS name,left(area,60) AS area,status
         FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
         ORDER BY name,id LIMIT 30`,p)).rows;
      snapshot.tables={totalsByStatus:counts,sample:tables,sampleLimit:30};
      evidence.push(`Mesas: ${counts.reduce((sum,c)=>sum+c.count,0)} no total; até 30 exibidas`);
    } else if(id==='food.menu.sample'){
      if(!await checkFoodResource(client,tenantId,companyId,branchId,'product'))
        throw new TenantAccessError(403,'AI_CAPABILITY_FORBIDDEN');
      const products=(await client.query<{name:string;category:string;priceCents:number}>(
        `SELECT left(name,100) AS name,category,price_cents AS "priceCents"
         FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
         ORDER BY name,id LIMIT 35`,p)).rows;
      snapshot.products={sample:products,sampleLimit:35};
      evidence.push(`Cardápio: amostra de ${products.length} produtos; não é o catálogo integral`);
    } else if(id==='food.finance.today'){
      if(role!=='manager'||!await checkFoodResource(client,tenantId,companyId,branchId,'report'))
        throw new TenantAccessError(403,'AI_CAPABILITY_FORBIDDEN');
      const zone=(await client.query<{timezone:string}>(
        'SELECT public.food_company_timezone($1,$2) AS timezone',[tenantId,companyId])).rows[0]?.timezone??'America/Sao_Paulo';
      const totals=(await client.query<{revenueCents:string;orders:string}>(
        `SELECT COALESCE(sum(m.amount_cents),0)::text AS "revenueCents",
           count(*)::text AS orders
         FROM (
           SELECT amount_cents FROM public.food_payment
           WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
             AND created_at >= (date_trunc('day',clock_timestamp() AT TIME ZONE $4) AT TIME ZONE $4)
           UNION ALL
           SELECT amount_cents FROM public.food_pos_sale
           WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
             AND created_at >= (date_trunc('day',clock_timestamp() AT TIME ZONE $4) AT TIME ZONE $4)
         ) m`,[...p,zone])).rows[0];
      snapshot.finance={todayManualRegistered:totals??{revenueCents:'0',orders:'0'},timezone:zone,
        warning:'São registros manuais; não representam conciliação bancária ou lucro.'};
      evidence.push(`Caixa manual de hoje: ${totals?.orders??'0'} registros, fuso ${zone}; não conciliado`);
    } else if(id==='food.stock.low'){
      if(role!=='manager'||!await checkFoodResource(client,tenantId,companyId,branchId,'stock'))
        throw new TenantAccessError(403,'AI_CAPABILITY_FORBIDDEN');
      const low=(await client.query<{name:string;unit:string;quantity:string;minQuantity:string}>(
        `SELECT left(name,100) AS name,unit,quantity::text AS quantity,
          min_quantity::text AS "minQuantity"
         FROM public.food_stock_item
         WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND quantity<=min_quantity
         ORDER BY name,id LIMIT 15`,p)).rows;
      const total=(await client.query<{count:number}>(
        `SELECT count(*)::int AS count FROM public.food_stock_item
         WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND quantity<=min_quantity`,p)).rows[0]?.count??0;
      snapshot.stock={lowStockSample:low,lowStockTotal:total,sampleLimit:15};
      evidence.push(`Estoque: ${total} itens no nível mínimo, amostra de até 15`);
    } else {
      throw new TenantAccessError(403,'AI_CAPABILITY_FORBIDDEN');
    }
  }
  return {snapshot,evidence};
}
