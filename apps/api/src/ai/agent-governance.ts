import type {ServerResponse} from 'node:http';
import {accessHandled,respond,fail,userFor,withContext} from '../auth/tenant-context';
import {ids,onlyKeys,readJson,type Service,type SessionRequest} from '../food/session-shared';
import {authorizeFoodAI} from './context';
import {verifyManager} from './agent-food';

async function context(req:SessionRequest,res:ServerResponse,service:Service){
 const identity=await userFor(req,res,service);
 if(identity===accessHandled){req.resume();return null;}
 if(!identity){req.resume();respond(res,401,{code:'UNAUTHENTICATED'});return null;}
 const scope=ids(req.params);
 if(!scope){req.resume();respond(res,404,{code:'NOT_FOUND'});return null;}
 return {identity,scope};
}
export async function agentActionHistory(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
 try{
  const actor=await context(req,res,service);if(!actor)return;
  const {identity,scope}=actor;
  const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
   const role=await authorizeFoodAI(client,scope);
   if(role!=='manager')return null;
   await verifyManager(client,scope,'table');
   const actions=(await client.query<{action:string;resourceId:string;resourceName:string;createdAt:Date}>(
     'SELECT action,resource_id AS "resourceId",resource_name AS "resourceName",created_at AS "createdAt" '+
     'FROM public.food_agent_action_audit WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 '+
     'ORDER BY created_at DESC,request_key DESC LIMIT 30',
     [scope.tenantId,scope.companyId,scope.branchId])).rows;
   return {actions};
  });
  return result?respond(res,200,result):respond(res,403,{code:'FORBIDDEN'});
 }catch(error){return fail(res,error);}
}
export async function agentStockWorkflow(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
 if(req.method==='POST'&&req.headers.origin!==trustedOrigin){
  req.resume();respond(res,403,{code:'FORBIDDEN_ORIGIN'});return;
 }
 try{
  const actor=await context(req,res,service);if(!actor)return;
  const {identity,scope}=actor;
  let enabled:boolean|undefined;
  if(req.method==='POST'){
   const body=await readJson(req,res);if(!body)return;
   if(!onlyKeys(body,['enabled'])||typeof body.enabled!=='boolean'){
    respond(res,400,{code:'INVALID_INPUT'});return;
   }
   enabled=body.enabled;
  }
  const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
   const role=await authorizeFoodAI(client,scope);
   if(role!=='manager')return null;
   await verifyManager(client,scope,'stock');
   if(typeof enabled==='boolean'){
    await client.query(
      "INSERT INTO public.food_agent_workflow_rule(tenant_id,company_id,branch_id,kind,enabled,updated_by) "+
      "VALUES($1,$2,$3,'stock_low',$4,$5) "+
      "ON CONFLICT(tenant_id,company_id,branch_id,kind) DO UPDATE "+
      "SET enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",
      [scope.tenantId,scope.companyId,scope.branchId,enabled,identity.userId]);
   }
   const row=(await client.query<{enabled:boolean;updatedAt:Date}>(
     "SELECT enabled,updated_at AS \"updatedAt\" FROM public.food_agent_workflow_rule "+
     "WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND kind='stock_low'",
      [scope.tenantId,scope.companyId,scope.branchId])).rows[0];
   const alerts=(await client.query<{id:string;itemId:string;itemName:string;quantity:string;minQuantity:string;createdAt:Date}>(
     'SELECT id,item_id AS "itemId",item_name AS "itemName",quantity::text AS quantity,'+
      'min_quantity::text AS "minQuantity",created_at AS "createdAt" '+
      'FROM public.food_agent_workflow_alert WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 '+
      'ORDER BY created_at DESC,id DESC LIMIT 20',
      [scope.tenantId,scope.companyId,scope.branchId])).rows;
   return {kind:'stock_low',enabled:row?.enabled??false,updatedAt:row?.updatedAt??null,
     alerts:alerts.map(a=>({...a,quantity:Number(a.quantity),minQuantity:Number(a.minQuantity)}))};
  });
  return result?respond(res,200,result):respond(res,403,{code:'FORBIDDEN'});
 }catch(error){return fail(res,error);}
}
