import type { IncomingMessage,ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import {accessHandled,fail,respond,userFor,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,onlyKeys,readJson,type SessionRequest} from './session-shared';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage & {params:SessionRequest['params']};
export function validWaiterMutation(value:unknown):value is {email:string;enabled:boolean}{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const body=value as Record<string,unknown>;
  return Object.keys(body).length===2&&onlyKeys(body,['email','enabled'])
    &&typeof body.email==='string'&&body.email.trim().length>=4&&body.email.length<=254
    &&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
    &&typeof body.enabled==='boolean';
}
export async function listFoodStaff(req:Request,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope=ids(req.params);if(!scope)return respond(res,404,{code:'NOT_FOUND'});
    const data=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'table'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const row=await client.query<{result:{error?:string;waiters?:unknown[];count?:number}}>(
        'SELECT public.food_staff_list($1,$2,$3) AS result',[scope.tenantId,scope.companyId,scope.branchId]);
      return row.rows[0]?.result??null;
    });
    if(!data)return respond(res,404,{code:'NOT_FOUND'});
    if(data.error==='forbidden')return respond(res,403,{code:'FORBIDDEN'});
    if(!Array.isArray(data.waiters))throw new Error('invalid waiter list');
    return respond(res,200,data);
  }catch(error){return fail(res,error);}
}
export async function assignFoodStaff(req:Request,res:ServerResponse,service:Service,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);if(!body)return;
    if(!validWaiterMutation(body))return respond(res,400,{code:'INVALID_STAFF'});
    const data=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'table'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const row=await client.query<{result:{error?:string;userId?:string;enabled?:boolean;changed?:boolean}}>(
        'SELECT public.food_staff_assign($1,$2,$3,$4,$5) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,body.email.trim().toLowerCase(),body.enabled]);
      return row.rows[0]?.result??null;
    });
    if(!data)return respond(res,404,{code:'NOT_FOUND'});
    if(data.error){
      const status=data.error==='forbidden'?403:data.error==='not_found'?404:400;
      return respond(res,status,{code:status===403?'FORBIDDEN':status===404?'MEMBER_NOT_FOUND':'INVALID_STAFF'});
    }
    if(typeof data.userId!=='string'||typeof data.changed!=='boolean'||typeof data.enabled!=='boolean')
      throw new Error('invalid staff assignment result');
    return respond(res,200,{enabled:data.enabled,changed:data.changed});
  }catch(error){return fail(res,error);}
}
