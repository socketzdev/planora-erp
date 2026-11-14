import {randomBytes} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,onlyKeys,readJson,type Service,type SessionRequest} from './session-shared';

function secret(req:IncomingMessage):string|null{
 const raw=req.headers.authorization;
 const match=typeof raw==='string'?/^Bearer ([a-f0-9]{64})$/.exec(raw):null;
 return match?.[1]??null;
}
function mapResult(res:ServerResponse,data:Record<string,unknown>|null){
 if(!data)return respond(res,503,{code:'UNAVAILABLE'});
 if(typeof data.error==='string'){
  const code=data.error.toUpperCase();
  return respond(res,data.error==='unauthorized'?401:data.error==='invalid'?400:
   data.error==='not_found'?404:409,{code});
 }
 return respond(res,200,data);
}
export async function manageFoodPrintDevice(req:SessionRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
 if(req.method==='POST'&&req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
 try{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled){req.resume();return;}
  if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
  const scope=ids(req.params);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  let action='get',name:string|null=null,token:string|null=null;
  if(req.method==='POST'){
   const body=await readJson(req,res);if(!body)return;
   if(!onlyKeys(body,['action','name'])||!['enroll','disable'].includes(String(body.action)))
     return respond(res,400,{code:'INVALID_INPUT'});
   action=String(body.action);
   if(action==='enroll'){
    if(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>60
      ||/[\u0000-\u001f\u007f]/.test(body.name))return respond(res,400,{code:'INVALID_NAME'});
    name=body.name.trim();token=randomBytes(32).toString('hex');
   }else if(Object.hasOwn(body,'name'))return respond(res,400,{code:'INVALID_INPUT'});
  }
  const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
   if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'print'))return null;
   await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
   return (await client.query<{data:Record<string,unknown>}>(
    'SELECT public.food_print_device_admin($1,$2,$3,$4,$5,$6) AS data',
    [scope.tenantId,scope.companyId,scope.branchId,action,token,name])).rows[0]?.data??null;
  });
  if(!result)return respond(res,404,{code:'NOT_FOUND'});
  if(result.error)return respond(res,403,{code:'FORBIDDEN'});
  if(token)return respond(res,200,{...result,token});
  return respond(res,200,result);
 }catch(error){return fail(res,error);}
}
export async function nextFoodDeviceJob(req:IncomingMessage,res:ServerResponse,service:Service):Promise<void>{
 const token=secret(req);if(!token)return respond(res,401,{code:'UNAUTHENTICATED'});
 try{
  const data=(await service.pool.query<{result:Record<string,unknown>}>(
   'SELECT public.food_print_device_next($1) AS result',[token])).rows[0]?.result??null;
  return mapResult(res,data);
 }catch(error){return fail(res,error);}
}
export async function writeFoodDeviceJob(req:IncomingMessage & {params:{jobId:string;operation:string}},res:ServerResponse,service:Service):Promise<void>{
 const token=secret(req);if(!token){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
 const jobId=req.params.jobId.toLowerCase();
 if(!uuid.test(jobId)||!['claim','report'].includes(req.params.operation)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
 try{
  const body=await readJson(req,res);if(!body)return;
  const attemptId=typeof body.attemptId==='string'?body.attemptId.toLowerCase():'';
  if(!uuid.test(attemptId))return respond(res,400,{code:'INVALID_ATTEMPT'});
  let sql='SELECT public.food_print_device_claim($1,$2::uuid,$3::uuid) AS result';
  let args:unknown[]=[token,jobId,attemptId];
  if(req.params.operation==='claim'){
   if(!onlyKeys(body,['attemptId'])||Object.keys(body).length!==1)return respond(res,400,{code:'INVALID_INPUT'});
  }else{
   if(!onlyKeys(body,['attemptId','state'])||Object.keys(body).length!==2
     ||!['unknown','sent_to_socket'].includes(String(body.state)))return respond(res,400,{code:'INVALID_INPUT'});
   sql='SELECT public.food_print_device_report($1,$2::uuid,$3::uuid,$4) AS result';
   args=[token,jobId,attemptId,body.state];
  }
  const data=(await service.pool.query<{result:Record<string,unknown>}>(sql,args)).rows[0]?.result??null;
  return mapResult(res,data);
 }catch(error){return fail(res,error);}
}
