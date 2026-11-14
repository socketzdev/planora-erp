import type {ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,onlyKeys,readJson,type Service,type SessionRequest} from './session-shared';

export async function seedFoodOnboardingTables(req:SessionRequest,res:ServerResponse,service:Service,origin:string):Promise<void>{
 if(req.headers.origin!==origin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
 try{
   const identity=await userFor(req,res,service);
   if(identity===accessHandled){req.resume();return;}
   if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
   const scope=ids(req.params);if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
   const body=await readJson(req,res);if(!body)return;
   if(!onlyKeys(body,[]))return respond(res,400,{code:'INVALID_INPUT'});
   const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
     if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'table'))return null;
     await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
     return (await client.query<{data:Record<string,unknown>}>(
       'SELECT public.food_onboarding_seed_tables($1,$2,$3) AS data',
       [scope.tenantId,scope.companyId,scope.branchId])).rows[0]?.data??null;
   });
   if(!result)return respond(res,404,{code:'NOT_FOUND'});
   if(result.error)return respond(res,result.error==='forbidden'?403:409,{code:String(result.error).toUpperCase()});
   return respond(res,200,result);
 }catch(error){return fail(res,error);}
}
