import type { ServerResponse } from 'node:http';
import { accessHandled,fail,respond,TenantAccessError,userFor,withContext } from '../auth/tenant-context';
import { ids,onlyKeys,readJson,type Service,type SessionRequest } from '../food/session-shared';
import { checkFoodResource,isFoodWaiter } from '../food/access';
import { authorizeFoodAI } from './context';
import { containsSensitiveInput,parseAIInput } from './contract';
import { GeminiError } from './gemini';
import { proposeProductWithGemini } from './agent-gemini';
import { proposeResourceWithGemini } from './agent-resource-gemini';
import { resourceCreationIntent,explicitResourceDetails,signResourceProposal,verifyResourceProposal,
  type ResourceAction,type ResourceProposal,type StockDraft,type TableDraft } from './agent-resource-proposal';
import { productCreationIntent,inputContainsExactPrice,signFoodAgentProposal,verifyFoodAgentProposal } from './agent-proposal';

type ProductResult={id:string;name:string;description:string;category:string;priceCents:number};
type StockResult={id:string;name:string;unit:string;quantity:string|number;minQuantity:string|number};
type TableResult={id:string;name:string;area:string;capacity:number|null};
type Scope={tenantId:string;companyId:string;branchId:string};
type Action='food.product.create'|ResourceAction;
const active=new Set<string>();

export async function verifyManager(client:import('pg').PoolClient,scope:Scope,resource:'product'|'stock'|'table'='product'):Promise<void>{
  if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,resource))
    throw new TenantAccessError(404,'NOT_FOUND');
  if(await isFoodWaiter(client,scope.tenantId,scope.companyId))
    throw new TenantAccessError(403,'FORBIDDEN');
  const result=await client.query<{allowed:boolean}>(
    'SELECT public.'+(resource==='product'?'food_lock_product_manage':resource==='stock'?'food_lock_service_manage':'food_lock_table_manage')+'($1,$2,$3) AS allowed',
    [scope.tenantId,scope.companyId,scope.branchId]);
  if(result.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
}
function handle(error:unknown,res:ServerResponse):void{
  if(error instanceof GeminiError)return respond(res,error.status,{code:error.code});
  if(error&&typeof error==='object'&&'code'in error){
    if(error.code==='P7001')return respond(res,429,{code:'AI_QUOTA_EXCEEDED'});
    if(error.code==='23505')return respond(res,409,{code:'PRODUCT_CONFLICT'});
    if(error.code==='42501')return respond(res,403,{code:'FORBIDDEN'});
    if(error.code==='23514'||error.code==='22003')return respond(res,400,{code:'INVALID_RESOURCE'});
  }
  return fail(res,error);
}

export async function planFoodAgent(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  let key:string|null=null;
  let acquired=false;
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);if(!body)return;
    if(!onlyKeys(body,['message','consent'])||body.consent!==true||typeof body.message!=='string')
      return respond(res,400,{code:'INVALID_INPUT'});
    const input=parseAIInput({message:body.message,history:[],consent:true});
    if(!input)return respond(res,400,{code:'INVALID_INPUT'});
    if(containsSensitiveInput(input))return respond(res,422,{code:'AI_SENSITIVE_INPUT'});
    const resourceAction=resourceCreationIntent(input.message);
    if(!resourceAction&&!productCreationIntent(input.message))return respond(res,400,{code:'AGENT_ACTION_NOT_SUPPORTED'});
    const resourceType=resourceAction==='food.stock.create'?'stock':resourceAction==='food.table.create'?'table':'product';
    const secret=process.env.BETTER_AUTH_SECRET;
    const apiKey=process.env.GEMINI_API_KEY;
    if(!secret||secret.length<32)return respond(res,503,{code:'AGENT_NOT_CONFIGURED'});
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      const role=await authorizeFoodAI(client,scope);
      if(role!=='manager')throw new TenantAccessError(403,'FORBIDDEN');
      await verifyManager(client,scope,resourceType);
    });
    if(!apiKey||apiKey.length<12)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    key=[scope.tenantId,scope.companyId,identity.userId].join(':');
    if(active.has(key)||active.size>=4)return respond(res,429,{code:'AI_BUSY'});
    active.add(key);
    acquired=true;
    const usage=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope,resourceType);
      const admission=await client.query<{remaining:number}>('SELECT public.food_ai_admit($1,$2,$3) AS remaining',
        [scope.tenantId,scope.companyId,scope.branchId]);
      return admission.rows[0]?.remaining??0;
    });
    if(resourceAction){
      const answer=await proposeResourceWithGemini(input.message,resourceAction,{apiKey,model:process.env.GEMINI_MODEL});
      await withContext(service.pool,identity,scope.tenantId,async client=>{await verifyManager(client,scope,resourceType);});
      if(!answer.draft||!explicitResourceDetails(input.message,answer.draft))
        return respond(res,200,{status:'clarification',
          message:answer.draft?'Confira nome, área ou quantidades e informe os dados explicitamente.':answer.clarification,
          model:answer.model,remainingToday:usage,tokenUsage:answer.tokenUsage});
      const signed=signResourceProposal(scope,identity,answer.draft,secret);
      return respond(res,200,{status:'approval_required',action:resourceAction,
        resource:signed.proposal.resource,expiresAt:new Date(signed.proposal.expiresAt).toISOString(),
        token:signed.token,model:answer.model,remainingToday:usage,tokenUsage:answer.tokenUsage});
    }
    const result=await proposeProductWithGemini(input.message,{apiKey,model:process.env.GEMINI_MODEL});
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope,'product');
    });
    if(result.product&&!inputContainsExactPrice(input.message,result.product.priceCents))
      return respond(res,200,{status:'clarification',message:'Preciso de um preço explícito em reais. Por exemplo: por R$ 49,90.',model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
    if(!result.product)
      return respond(res,200,{status:'clarification',message:result.clarification,model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
    const signed=signFoodAgentProposal(scope,identity,result.product,secret);
    return respond(res,200,{status:'approval_required',action:'food.product.create',
      product:signed.proposal.product,expiresAt:new Date(signed.proposal.expiresAt).toISOString(),
      token:signed.token,model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
  }catch(error){return handle(error,res);}
  finally{if(acquired&&key)active.delete(key);}
}

export async function executeFoodAgent(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);if(!body)return;
    if(!onlyKeys(body,['token'])||typeof body.token!=='string')
      return respond(res,400,{code:'INVALID_INPUT'});
    const secret=process.env.BETTER_AUTH_SECRET;
    const proposal=secret?verifyFoodAgentProposal(body.token,scope,identity,secret):null;
    const extended=!proposal&&secret?verifyResourceProposal(body.token,scope,identity,secret):null;
    if(!proposal){
      if(!extended)return respond(res,403,{code:'AGENT_PROPOSAL_INVALID'});
      return await executeResourceAction(service,identity,scope,extended,res);
    }
    const product=proposal.product;
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
      const params=[scope.tenantId,scope.companyId,scope.branchId,product.name,product.description,product.category,product.priceCents,identity.userId,proposal.key];
      const inserted=await client.query<ProductResult>(
        'INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key) '+
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_product_request_unique DO NOTHING '+
        'RETURNING id,name,description,category,price_cents AS "priceCents"',params);
      if(inserted.rows[0]){
        await recordAudit(client,scope,identity.userId,proposal.key,'food.product.create',inserted.rows[0].id,inserted.rows[0].name);
        return {product:inserted.rows[0],replayed:false};
      }
      const existing=await client.query<ProductResult>(
        'SELECT id,name,description,category,price_cents AS "priceCents" FROM public.food_product '+
        'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
        [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key]);
      const row=existing.rows[0];
      if(!row||row.name!==product.name||row.description!==product.description||row.category!==product.category
        ||row.priceCents!==product.priceCents)throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
      await recordAudit(client,scope,identity.userId,proposal.key,'food.product.create',row.id,row.name);
      return {product:row,replayed:true};
    });
    return respond(res,result.replayed?200:201,{status:'completed',...result,action:'food.product.create'});
  }catch(error){return handle(error,res);}
}


async function recordAudit(client:import('pg').PoolClient,scope:Scope,userId:string,requestKey:string,
 action:Action,resourceId:string,resourceName:string):Promise<void>{
  await client.query(
    'INSERT INTO public.food_agent_action_audit(tenant_id,company_id,branch_id,user_id,request_key,action,resource_id,resource_name) '+
    'VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
    [scope.tenantId,scope.companyId,scope.branchId,userId,requestKey,action,resourceId,resourceName]);
  const audit=await client.query<{action:string;resource_id:string;resource_name:string}>(
    'SELECT action,resource_id::text,resource_name FROM public.food_agent_action_audit '+
    'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND request_key=$5',
    [scope.tenantId,scope.companyId,scope.branchId,userId,requestKey]);
  const row=audit.rows[0];
  if(!row||row.action!==action||row.resource_id!==resourceId||row.resource_name!==resourceName)
    throw new TenantAccessError(409,'AGENT_AUDIT_CONFLICT');
}

async function executeResourceAction(
 service:import('../food/session-shared').Service,
 identity:import('../auth/tenant-context').Identity,
 scope:Scope,proposal:ResourceProposal,res:ServerResponse
):Promise<void>{
 const isStock=proposal.action==='food.stock.create';
 const output=await withContext(service.pool,identity,scope.tenantId,async client=>{
   await verifyManager(client,scope,isStock?'stock':'table');
   if(isStock){
     const draft=proposal.resource as StockDraft;
     const inserted=await client.query<StockResult>(
       'INSERT INTO public.food_stock_item(tenant_id,company_id,branch_id,name,unit,quantity,min_quantity,created_by,request_key) '+
       'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_stock_item_request_unique DO NOTHING '+
       'RETURNING id,name,unit,quantity,min_quantity AS "minQuantity"',
       [scope.tenantId,scope.companyId,scope.branchId,draft.name,draft.unit,draft.quantity,draft.minQuantity,identity.userId,proposal.key]);
     const existing=inserted.rows[0]??(await client.query<StockResult>(
       'SELECT id,name,unit,quantity,min_quantity AS "minQuantity" FROM public.food_stock_item '+
       'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
       [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key])).rows[0];
     if(!existing||existing.name!==draft.name||existing.unit!==draft.unit
       ||Number(existing.quantity)!==draft.quantity||Number(existing.minQuantity)!==draft.minQuantity)
       throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
     await recordAudit(client,scope,identity.userId,proposal.key,proposal.action,existing.id,existing.name);
     return {action:proposal.action,resource:{id:existing.id,name:existing.name,unit:existing.unit,
       quantity:Number(existing.quantity),minQuantity:Number(existing.minQuantity)},replayed:!inserted.rows[0]};
   }
   const draft=proposal.resource as TableDraft;
   const inserted=await client.query<TableResult>(
     'INSERT INTO public.food_table(tenant_id,company_id,branch_id,name,area,capacity,created_by,request_key) '+
     'VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_table_request_unique DO NOTHING '+
     'RETURNING id,name,area,capacity',
     [scope.tenantId,scope.companyId,scope.branchId,draft.name,draft.area,draft.capacity,identity.userId,proposal.key]);
   const existing=inserted.rows[0]??(await client.query<TableResult>(
     'SELECT id,name,area,capacity FROM public.food_table '+
     'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
     [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key])).rows[0];
   if(!existing||existing.name!==draft.name||existing.area!==draft.area||existing.capacity!==draft.capacity)
     throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
   await recordAudit(client,scope,identity.userId,proposal.key,proposal.action,existing.id,existing.name);
   return {action:proposal.action,resource:existing,replayed:!inserted.rows[0]};
 });
 return respond(res,output.replayed?200:201,{status:'completed',...output});
}
