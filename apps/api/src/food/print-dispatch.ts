import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,readJson,onlyKeys,sqlError,type Service,type SessionRequest} from './session-shared';
type Request=SessionRequest & {params:SessionRequest['params']&{jobId:string}};
function target(req:Request){
  const scope=ids(req.params),jobId=req.params.jobId.toLowerCase();
  return scope&&uuid.test(jobId)?{...scope,jobId}:null;
}
function resultError(v:Record<string,unknown>|null){
  if(!v)return {status:404,code:'NOT_FOUND'};
  switch(v.error){
    case 'forbidden':return {status:403,code:'FORBIDDEN'};
    case 'not_found':return {status:404,code:'NOT_FOUND'};
    case 'already_confirmed':return {status:409,code:'ALREADY_CONFIRMED'};
    case 'already_dispatched':return {status:409,code:'ALREADY_DISPATCHED'};
    case 'attempt_conflict':return {status:409,code:'ATTEMPT_CONFLICT'};
    case 'state_conflict':return {status:409,code:'DISPATCH_STATE_CONFLICT'};
    case 'retry_limit':return {status:409,code:'RETRY_LIMIT'};
    case 'not_dispatched':return {status:409,code:'NOT_DISPATCHED'};
    case 'invalid':return {status:400,code:'INVALID_DISPATCH'};
    default:return null;
  }
}
async function execute(req:Request,res:ServerResponse,service:Service,origin:string,operation:'claim'|'report'){
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const scope=target(req);
  if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  const body=await readJson(req,res);
  if(!body)return;
  let sql:string;let args:unknown[];
  const attemptId=typeof body.attemptId==='string'?body.attemptId.toLowerCase():'';
  if(!uuid.test(attemptId))return respond(res,400,{code:'INVALID_DISPATCH'});
  if(operation==='claim'){
    const terminalId=typeof body.terminalId==='string'?body.terminalId.toLowerCase():'';
    const retry=body.manualRetry===true;
    const reason=typeof body.reason==='string'?body.reason.trim():'';
    if(!onlyKeys(body,['attemptId','terminalId','manualRetry','reason'])
      ||!uuid.test(terminalId)||typeof body.manualRetry!=='boolean'||typeof body.reason!=='string'
      ||reason.length>120||/[\u0000-\u001f\u007f]/.test(reason)
      ||(retry&&reason.length<8))
      return respond(res,400,{code:'INVALID_DISPATCH'});
    sql='SELECT public.food_print_dispatch_claim($1,$2,$3,$4,$5,$6,$7,$8) AS result';
    args=[scope.tenantId,scope.companyId,scope.branchId,scope.jobId,attemptId,terminalId,retry,reason];
  }else{
    if(!onlyKeys(body,['attemptId','state'])||Object.keys(body).length!==2
      ||!['unknown','sent_to_socket'].includes(String(body.state)))
      return respond(res,400,{code:'INVALID_DISPATCH'});
    sql='SELECT public.food_print_dispatch_report($1,$2,$3,$4,$5,$6) AS result';
    args=[scope.tenantId,scope.companyId,scope.branchId,scope.jobId,attemptId,body.state];
  }
  const identity=await userFor(req,res,service);
  if(identity===accessHandled)return;
  if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
  const out=await withContext(service.pool,identity,scope.tenantId,async client=>{
    if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'print'))return null;
    await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
    return (await client.query<{result:Record<string,unknown>}>(sql,args)).rows[0]?.result??null;
  });
  const mapped=resultError(out);
  if(mapped)return respond(res,mapped.status,{code:mapped.code});
  if(!out||typeof out.replayed!=='boolean'||!['claimed','sent_to_socket','unknown'].includes(String(out.state)))
    return respond(res,503,{code:'INVALID_DISPATCH_RESPONSE'});
  return respond(res,200,out);
}
export async function claimFoodPrintDispatch(req:Request,res:ServerResponse,service:Service,origin:string):Promise<void>{
  try{await execute(req,res,service,origin,'claim');}
  catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
export async function reportFoodPrintDispatch(req:Request,res:ServerResponse,service:Service,origin:string):Promise<void>{
  try{await execute(req,res,service,origin,'report');}
  catch(error){const mapped=sqlError(error);return mapped?respond(res,mapped.status,{code:mapped.code}):fail(res,error);}
}
