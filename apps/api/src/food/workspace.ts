import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { accessHandled,fail,respond,userFor,uuid,withContext } from '../auth/tenant-context';
import { checkFoodResource,isFoodWaiter } from './access';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage & {params:{tenantId:string;companyId:string}};
export async function foodWorkspaceAccess(req:Request,res:ServerResponse,service:Service):Promise<void>{
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled)return;
    if(!identity)return respond(res,401,{code:'UNAUTHENTICATED'});
    const tenantId=req.params.tenantId.toLowerCase(),companyId=req.params.companyId.toLowerCase();
    if(!uuid.test(tenantId)||!uuid.test(companyId))return respond(res,404,{code:'NOT_FOUND'});
    const value=await withContext(service.pool,identity,tenantId,async client=>{
      if(!await checkFoodResource(client,tenantId,companyId,null,'table'))return null;
      const waiter=await isFoodWaiter(client,tenantId,companyId);
      return {role:waiter?'waiter':'standard'};
    });
    return value?respond(res,200,value):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){return fail(res,error);}
}
