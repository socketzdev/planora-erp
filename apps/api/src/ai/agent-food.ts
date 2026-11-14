import type { ServerResponse } from 'node:http';
import { accessHandled,fail,respond,TenantAccessError,userFor,withContext } from '../auth/tenant-context';
import { ids,onlyKeys,readJson,type Service,type SessionRequest } from '../food/session-shared';
import { checkFoodResource,isFoodWaiter } from '../food/access';
import { authorizeFoodAI } from './context';
import { containsSensitiveInput,parseAIInput } from './contract';
import { GeminiError } from './gemini';
import { proposeProductWithGemini } from './agent-gemini';
import { productCreationIntent,inputContainsExactPrice,signFoodAgentProposal,verifyFoodAgentProposal } from './agent-proposal';
import { operationIntent,explicitNumbersMatch,signAgentOperation,verifyAgentOperation,type AgentOperationAction,type AgentCreateTable,type AgentCreateStock } from './agent-operations';
import { planAgentOperationWithGemini } from './agent-operation-gemini';

type ProductResult={id:string;name:string;description:string;category:string;priceCents:number};
type TableResult={id:string;name:string;area:string;capacity:number|null;status:string};
type StockResult={id:string;name:string;unit:string;quantity:string|number;minQuantity:string|number};
const active=new Set<string>();

async function audit(client:import('pg').PoolClient,scope:{tenantId:string;companyId:string;branchId:string},key:string,action:string,event:'prepared'|'completed',id:string|null=null):Promise<void>{
 await client.query('SELECT public.food_agent_audit_record($1,$2,$3,$4,$5,$6,$7)',[
  scope.tenantId,scope.companyId,scope.branchId,key,action,event,id]);
}


async function verifyManager(client:import('pg').PoolClient,scope:{tenantId:string;companyId:string;branchId:string},resource:'product'|'table'|'stock'='product'):Promise<void>{
  if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,resource))
    throw new TenantAccessError(404,'NOT_FOUND');
  if(await isFoodWaiter(client,scope.tenantId,scope.companyId))
    throw new TenantAccessError(403,'FORBIDDEN');
  const result=await client.query<{allowed:boolean}>(
    resource==='product'?'SELECT public.food_lock_product_manage($1,$2,$3) AS allowed':'SELECT public.food_lock_service_manage($1,$2,$3) AS allowed',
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
    const operation=operationIntent(input.message);
    const createProduct=productCreationIntent(input.message);
    if((!operation&&!createProduct)||(operation&&createProduct))return respond(res,400,{code:'AGENT_ACTION_NOT_SUPPORTED'});
    const resource=operation==='food.table.create'?'table':operation==='food.stock.create'?'stock':'product';
    const secret=process.env.BETTER_AUTH_SECRET;
    const apiKey=process.env.GEMINI_API_KEY;
    if(!secret||secret.length<32)return respond(res,503,{code:'AGENT_NOT_CONFIGURED'});
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      const role=await authorizeFoodAI(client,scope);
      if(role!=='manager')throw new TenantAccessError(403,'FORBIDDEN');
      await verifyManager(client,scope,resource);
    });
    if(!apiKey||apiKey.length<12)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    key=[scope.tenantId,scope.companyId,identity.userId].join(':');
    if(active.has(key)||active.size>=4)return respond(res,429,{code:'AI_BUSY'});
    active.add(key);
    acquired=true;
    const usage=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope,resource);
      const admission=await client.query<{remaining:number}>('SELECT public.food_ai_admit($1,$2,$3) AS remaining',
        [scope.tenantId,scope.companyId,scope.branchId]);
      return admission.rows[0]?.remaining??0;
    });
    if(operation){
      const result=await planAgentOperationWithGemini(input.message,operation,{apiKey,model:process.env.GEMINI_MODEL});
      await withContext(service.pool,identity,scope.tenantId,async client=>verifyManager(client,scope,resource));
      if(!result.data||!explicitNumbersMatch(operation,input.message,result.data))
        return respond(res,200,{status:'clarification',
          message:result.data?'Os números precisam estar explícitos no seu pedido. Especifique quantidade e medidas.':result.clarification,
          model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
      const signed=signAgentOperation(scope,identity,operation,result.data,secret);
      await withContext(service.pool,identity,scope.tenantId,async client=>{
        await verifyManager(client,scope,resource);
        await audit(client,scope,signed.proposal.key,operation,'prepared');
      });
      return respond(res,200,{status:'approval_required',action:operation,data:signed.proposal.data,
        expiresAt:new Date(signed.proposal.expiresAt).toISOString(),token:signed.token,
        model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
    }
    const result=await proposeProductWithGemini(input.message,{apiKey,model:process.env.GEMINI_MODEL});
    await withContext(service.pool,identity,scope.tenantId,async client=>verifyManager(client,scope));
    if(result.product&&!inputContainsExactPrice(input.message,result.product.priceCents))
      return respond(res,200,{status:'clarification',message:'Preciso de um preço explícito em reais. Por exemplo: por R$ 49,90.',model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
    if(!result.product)
      return respond(res,200,{status:'clarification',message:result.clarification,model:result.model,remainingToday:usage,tokenUsage:result.tokenUsage});
    const signed=signFoodAgentProposal(scope,identity,result.product,secret);
    await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
      await audit(client,scope,signed.proposal.key,'food.product.create','prepared');
    });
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
    const productProposal=secret?verifyFoodAgentProposal(body.token,scope,identity,secret):null;
    const operationProposal=secret&&!productProposal?verifyAgentOperation(body.token,scope,identity,secret):null;
    if(!productProposal&&!operationProposal)return respond(res,403,{code:'AGENT_PROPOSAL_INVALID'});
    if(operationProposal){
      const proposal=operationProposal;
      const resource=proposal.action==='food.table.create'?'table':'stock';
      const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
        await verifyManager(client,scope,resource);
        if(proposal.action==='food.table.create'){
          const table=proposal.data as AgentCreateTable;
          const params=[scope.tenantId,scope.companyId,scope.branchId,table.name,table.area,table.capacity,identity.userId,proposal.key];
          const written=await client.query<TableResult>(
            'INSERT INTO public.food_table(tenant_id,company_id,branch_id,name,area,capacity,created_by,request_key) '+
            'VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_table_request_unique DO NOTHING '+
            'RETURNING id,name,area,capacity,status',params);
          const existing=written.rows[0]??(await client.query<TableResult>(
            'SELECT id,name,area,capacity,status FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
            [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key])).rows[0];
          if(!existing||existing.name!==table.name||existing.area!==table.area||existing.capacity!==table.capacity)
            throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
          await audit(client,scope,proposal.key,proposal.action,'completed',existing.id);
          return {table:existing,replayed:!written.rows[0]};
        }
        const stock=proposal.data as AgentCreateStock;
        const params=[scope.tenantId,scope.companyId,scope.branchId,stock.name,stock.unit,stock.quantity,stock.minQuantity,identity.userId,proposal.key];
        const written=await client.query<StockResult>(
          'INSERT INTO public.food_stock_item(tenant_id,company_id,branch_id,name,unit,quantity,min_quantity,created_by,request_key) '+
          'VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_stock_item_request_unique DO NOTHING '+
          'RETURNING id,name,unit,quantity,min_quantity AS "minQuantity"',params);
        const existing=written.rows[0]??(await client.query<StockResult>(
          'SELECT id,name,unit,quantity,min_quantity AS "minQuantity" FROM public.food_stock_item WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
          [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key])).rows[0];
        if(!existing||existing.name!==stock.name||existing.unit!==stock.unit
          ||Number(existing.quantity)!==stock.quantity||Number(existing.minQuantity)!==stock.minQuantity)
          throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
        await audit(client,scope,proposal.key,proposal.action,'completed',existing.id);
        return {item:{...existing,quantity:Number(existing.quantity),minQuantity:Number(existing.minQuantity)},replayed:!written.rows[0]};
      });
      return respond(res,result.replayed?200:201,{status:'completed',action:proposal.action,...result});
    }
    const proposal=productProposal!;
    const product=proposal.product;
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await verifyManager(client,scope);
      const params=[scope.tenantId,scope.companyId,scope.branchId,product.name,product.description,product.category,product.priceCents,identity.userId,proposal.key];
      const inserted=await client.query<ProductResult>(
        'INSERT INTO public.food_product(tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key) '+
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_product_request_unique DO NOTHING '+
        'RETURNING id,name,description,category,price_cents AS "priceCents"',params);
      const row=inserted.rows[0]??(await client.query<ProductResult>(
        'SELECT id,name,description,category,price_cents AS "priceCents" FROM public.food_product '+
        'WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5',
        [scope.tenantId,scope.companyId,scope.branchId,identity.userId,proposal.key])).rows[0];
      if(!row||row.name!==product.name||row.description!==product.description||row.category!==product.category
        ||row.priceCents!==product.priceCents)throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
      await audit(client,scope,proposal.key,proposal.action,'completed',row.id);
      return {product:row,replayed:!inserted.rows[0]};
    });
    return respond(res,result.replayed?200:201,{status:'completed',...result,action:'food.product.create'});
  }catch(error){return handle(error,res);}
}

export async function foodAgentAuditHistory(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
 try{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  const scope=ids(req.params);
  if(!scope)return respond(res,404,{code:'NOT_FOUND'});
  const events=await withContext(service.pool,identity,scope.tenantId,async client=>{
    await verifyManager(client,scope,'table');
    const row=await client.query<{events:unknown}>(
      'SELECT public.food_agent_audit_recent($1,$2,$3) AS events',
      [scope.tenantId,scope.companyId,scope.branchId]);
    return row.rows[0]?.events??[];
  });
  return respond(res,200,{events});
 }catch(error){return handle(error,res);}
}
