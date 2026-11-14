import type { ServerResponse } from 'node:http';
import { accessHandled,fail,respond,TenantAccessError,userFor,withContext } from '../auth/tenant-context';
import { ids,onlyKeys,readJson,type Service,type SessionRequest } from '../food/session-shared';
import { checkFoodResource,isFoodWaiter } from '../food/access';
import { authorizeFoodAI } from './context';
import { containsSensitiveInput,parseAIInput } from './contract';
import { GeminiError } from './gemini';
import { proposeProductWithGemini } from './agent-gemini';
import { productCreationIntent,inputContainsExactPrice,signFoodAgentProposal,verifyFoodAgentProposal } from './agent-proposal';

type ProductResult={id:string;name:string;description:string;category:string;priceCents:number};
const active=new Set<string>();

async function verifyManager(client:import('pg').PoolClient,scope:{tenantId:string;companyId:string;branchId:string}):Promise<void>{
  if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'product'))
    throw new TenantAccessError(404,'NOT_FOUND');
  if(await isFoodWaiter(client,scope.tenantId,scope.companyId))
    throw new TenantAccessError(403,'FORBIDDEN');
  const result=await client.query<{allowed:boolean}>(
    'SELECT public.food_lock_product_manage($1,$2,$3) AS allowed',
    [scope.tenantId,scope.companyId,scope.branchId]);
  if(result.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
}
function handle(error:unknown,res:ServerResponse):void{
  if(error instanceof GeminiError)return respond(res,error.status,{code:error.code});
  if(error&&typeof error==='object'&&'code'in error){
    if(error.code==='P7001')return respond(res,429,{code:'AI_QUOTA_EXCEEDED'});
    if(error.code==='23505')return respond(res,409,{code:'PRODUCT_CONFLICT'});
    if(error.code==='42501')return respond(res,403,{code:'FORBIDDEN'});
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
    if(!productCreationIntent(input.message))return respond(res,400,{code:'AGENT_ACTION_NOT_SUPPORTED'});
    const secret=process.env.BETTER_AUTH_SECRET;
    const apiKey=process.env.GEMINI_API_KEY;
    if(!secret||secret.length<32)return respond(res,503,{code:'AGENT_NOT_CONFIGURED'});
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      const role=await authorizeFoodAI(client,scope);
      if(role!=='manager')throw new TenantAccessError(403,'FORBIDDEN');
      await verifyManager(client,scope);
    });
    if(!apiKey||apiKey.length<12)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    key=[scope.tenantId,scope.companyId,identity.userId].join(':');
    if(active.has(key)||active.size>=4)return respond(res,429,{code:'AI_BUSY'});
    active.add(key);
    acquired=true;
    const usage=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
      const admission=await client.query<{remaining:number}>('SELECT public.food_ai_admit($1,$2,$3) AS remaining',
        [scope.tenantId,scope.companyId,scope.branchId]);
      return admission.rows[0]?.remaining??0;
    });
    const result=await proposeProductWithGemini(input.message,{apiKey,model:process.env.GEMINI_MODEL});
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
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
    if(!proposal)return respond(res,403,{code:'AGENT_PROPOSAL_INVALID'});
    const product=proposal.product;
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
      const params=[scope.tenantId,scope.companyId,scope.branchId,product.name,product.description,product.category,product.priceCents,identity.userId,proposal.key];
      const inserted=await client.query<ProductResult>(
        'INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key) '+
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_product_request_unique DO NOTHING '+
        'RETURNING id,name,description,category,price_cents AS "priceCents"',params);
      if(inserted.rows[0])return {product:inserted.rows[0],replayed:false};
      const existing=await client.query<ProductResult>(
        'SELECT id,name,description,category,price_cents AS "priceCents" FROM public.food_product '+
        'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
        [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key]);
      const row=existing.rows[0];
      if(!row||row.name!==product.name||row.description!==product.description||row.category!==product.category
        ||row.priceCents!==product.priceCents)throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
      return {product:row,replayed:true};
    });
    return respond(res,result.replayed?200:201,{status:'completed',...result,action:'food.product.create'});
  }catch(error){return handle(error,res);}
}
