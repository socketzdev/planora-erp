import type {ServerResponse} from 'node:http';
import {accessHandled,respond,fail,TenantAccessError,userFor,withContext} from '../auth/tenant-context';
import {checkFoodResource,isFoodWaiter} from '../food/access';
import {ids,readJson,onlyKeys,type SessionRequest,type Service} from '../food/session-shared';

type WorkflowRow={id:string;kind:'low_stock'|'table_attention';intervalMinutes:number;enabled:boolean;nextRunAt:string|null;lastRunAt:string|null};
type WorkflowRun={id:string;kind:'low_stock'|'table_attention';count:number;evaluatedAt:string};
type State={workflows:WorkflowRow[];runs:WorkflowRun[]};
const kinds=new Set(['low_stock','table_attention']);
const intervals=new Set([15,60,240,1440]);

async function authorize(client:import('pg').PoolClient,scope:{tenantId:string;companyId:string;branchId:string}):Promise<void>{
  if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'stock'))
    throw new TenantAccessError(404,'NOT_FOUND');
  if(await isFoodWaiter(client,scope.tenantId,scope.companyId))
    throw new TenantAccessError(403,'FORBIDDEN');
  const permission=await client.query<{allowed:boolean}>(
    'SELECT public.food_lock_service_manage($1,$2,$3) AS allowed',
    [scope.tenantId,scope.companyId,scope.branchId]);
  if(permission.rows[0]?.allowed!==true)throw new TenantAccessError(403,'FORBIDDEN');
}
function handle(res:ServerResponse,error:unknown):void{
  if(error&&typeof error==='object'&&'code'in error&&error.code==='42501')
    return respond(res,403,{code:'FORBIDDEN'});
  return fail(res,error);
}
export async function listFoodAgentWorkflows(req:SessionRequest,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope=ids(req.params);
    if(!scope)return respond(res,404,{code:'NOT_FOUND'});
    const state=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await authorize(client,scope);
      const query=await client.query<{state:State}>(
        'SELECT public.food_ai_workflow_list($1,$2,$3) AS state',
        [scope.tenantId,scope.companyId,scope.branchId]);
      return query.rows[0]?.state??{workflows:[],runs:[]};
    });
    return respond(res,200,state);
  }catch(error){return handle(res,error);}
}
export async function setFoodAgentWorkflow(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const input=await readJson(req,res);if(!input)return;
    if(!onlyKeys(input,['kind','intervalMinutes','enabled'])||Object.keys(input).length!==3
      ||typeof input.kind!=='string'||!kinds.has(input.kind)
      ||typeof input.intervalMinutes!=='number'||!intervals.has(input.intervalMinutes)
      ||typeof input.enabled!=='boolean')return respond(res,400,{code:'INVALID_WORKFLOW'});
    const state=await withContext(service.pool,identity,scope.tenantId,async client=>{
      await authorize(client,scope);
      const updated=await client.query<{workflow:WorkflowRow}>(
        'SELECT public.food_ai_workflow_manage($1,$2,$3,$4,$5,$6) AS workflow',
        [scope.tenantId,scope.companyId,scope.branchId,input.kind,input.intervalMinutes,input.enabled]);
      return updated.rows[0]?.workflow??null;
    });
    if(!state)return respond(res,503,{code:'UNAVAILABLE'});
    return respond(res,200,{workflow:state});
  }catch(error){return handle(res,error);}
}
