import type {IncomingMessage,ServerResponse} from 'node:http';
import type {createAuth} from '../auth/auth';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,onlyKeys,readJson,sqlError} from './session-shared';
type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage&{params:{tenantId:string;companyId:string;branchId:string;productId:string}};
type RecipeRow={stockItemId:string;name:string;unit:string;quantityPerProduct:string};
const allowedQuantity=(q:unknown)=>typeof q==='number'&&Number.isFinite(q)
  &&q>0&&q<=100000&&Math.abs(q*1000-Math.round(q*1000))<1e-6;
function scope(req:Request){
  const result=ids(req.params),productId=req.params.productId.toLowerCase();
  return result&&uuid.test(productId)?{...result,productId}:null;
}
const recipeSql="SELECT r.stock_item_id AS \"stockItemId\",s.name,s.unit,r.quantity_per_product::text AS \"quantityPerProduct\"\n FROM public.food_recipe_ingredient r JOIN public.food_stock_item s\n ON s.tenant_id=r.tenant_id AND s.company_id=r.company_id AND s.branch_id=r.branch_id AND s.id=r.stock_item_id\n WHERE r.tenant_id=$1 AND r.company_id=$2 AND r.branch_id=$3 AND r.product_id=$4 ORDER BY s.name,r.stock_item_id";
async function loadRecipe(client:import('pg').PoolClient,keys:{tenantId:string;companyId:string;branchId:string;productId:string}){
  const valid=(await client.query('SELECT 1 FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4',
    [keys.tenantId,keys.companyId,keys.branchId,keys.productId])).rowCount===1;
  if(!valid)return null;
  const rows=(await client.query<RecipeRow>(recipeSql,[keys.tenantId,keys.companyId,keys.branchId,keys.productId])).rows;
  return rows.map(r=>({stockItemId:r.stockItemId,name:r.name,unit:r.unit,quantityPerProduct:Number(r.quantityPerProduct)}));
}
export async function getFoodRecipe(req:Request,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const keys=scope(req);
    if(!keys)return respond(res,404,{code:'NOT_FOUND'});
    const rows=await withContext(service.pool,identity,keys.tenantId,async client=>{
      if(!await checkFoodResource(client,keys.tenantId,keys.companyId,keys.branchId,'stock'))return null;
      await requireFoodManager(client,keys.tenantId,keys.companyId,keys.branchId);
      return await loadRecipe(client,keys);
    });
    return rows?respond(res,200,{productId:keys.productId,items:rows,canManage:true}):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function replaceFoodRecipe(req:Request,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const keys=scope(req);
    if(!keys){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['items'])||Object.keys(body).length!==1||!Array.isArray(body.items)
      ||body.items.length>30)return respond(res,400,{code:'INVALID_RECIPE'});
    const seen=new Set<string>(),items:{stockItemId:string;quantityPerProduct:number}[]=[];
    for(const value of body.items){
      if(!value||typeof value!=='object'||Array.isArray(value))
        return respond(res,400,{code:'INVALID_RECIPE'});
      const item=value as Record<string,unknown>;
      if(!onlyKeys(item,['stockItemId','quantityPerProduct'])||Object.keys(item).length!==2
        ||typeof item.stockItemId!=='string'||!uuid.test(item.stockItemId)
        ||!allowedQuantity(item.quantityPerProduct))
        return respond(res,400,{code:'INVALID_RECIPE'});
      const stockItemId=item.stockItemId.toLowerCase();
      if(seen.has(stockItemId))return respond(res,400,{code:'INVALID_RECIPE'});
      seen.add(stockItemId);
      items.push({stockItemId,quantityPerProduct:item.quantityPerProduct as number});
    }
    const result=await withContext(service.pool,identity,keys.tenantId,async client=>{
      if(!await checkFoodResource(client,keys.tenantId,keys.companyId,keys.branchId,'stock'))return null;
      await requireFoodManager(client,keys.tenantId,keys.companyId,keys.branchId);
      const row=(await client.query<{result:{error?:string;replayed?:boolean}}>(
        'SELECT public.food_replace_recipe($1,$2,$3,$4,$5::jsonb) AS result',
        [keys.tenantId,keys.companyId,keys.branchId,keys.productId,JSON.stringify(items)])).rows[0]?.result;
      if(row?.error)return {error:row.error};
      const loaded=await loadRecipe(client,keys);
      return loaded?{items:loaded,replayed:row?.replayed===true}:{error:'product_not_found'};
    });
    if(!result)return respond(res,404,{code:'NOT_FOUND'});
    if('error' in result){
      if(result.error==='forbidden')return respond(res,403,{code:'FORBIDDEN'});
      if(result.error==='product_not_found'||result.error==='stock_not_found')
        return respond(res,404,{code:result.error==='product_not_found'?'PRODUCT_NOT_FOUND':'STOCK_NOT_FOUND'});
      return respond(res,400,{code:'INVALID_RECIPE'});
    }
    return respond(res,200,{productId:keys.productId,items:result.items,replayed:result.replayed});
  }catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
