import type {IncomingMessage,ServerResponse} from 'node:http';
import {accessHandled,fail,respond,userFor,uuid,withContext} from '../auth/tenant-context';
import {checkFoodResource,requireFoodManager} from './access';
import {ids,onlyKeys,readJson,type Service,type SessionRequest} from './session-shared';

const publicUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function readPublicFoodMenu(req:IncomingMessage & {params:{publicId:string}},res:ServerResponse,service:Service):Promise<void>{
  try{
    const id=req.params.publicId;
    if(!publicUuid.test(id))return respond(res,404,{code:'NOT_FOUND'});
    const result=await service.pool.query<{data:{companyName:string;branchName:string;products:unknown[];orderingEnabled:false}|null}>(
      'SELECT public.food_public_menu_read($1::uuid) AS data',[id.toLowerCase()]);
    return result.rows[0]?.data?respond(res,200,result.rows[0].data):respond(res,404,{code:'NOT_FOUND'});
  }catch(error){return fail(res,error);}
}
export async function managePublicFoodMenu(req:SessionRequest,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.method!=='GET'&&req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try{
    const identity=await userFor(req,res,service);
    if(identity===accessHandled){req.resume();return;}
    if(!identity){req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params);
    if(!scope){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    let action='get';
    if(req.method==='POST'){
      const body=await readJson(req,res);if(!body)return;
      if(!onlyKeys(body,['action'])||typeof body.action!=='string'||!['enable','disable','rotate'].includes(body.action))
        return respond(res,400,{code:'INVALID_INPUT'});
      action=body.action;
    }
    const data=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if(!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'product'))return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      return (await client.query<{data:Record<string,unknown>}>(
        'SELECT public.food_public_menu_admin($1,$2,$3,$4) AS data',
        [scope.tenantId,scope.companyId,scope.branchId,action])).rows[0]?.data??null;
    });
    if(!data)return respond(res,404,{code:'NOT_FOUND'});
    if(data.error)return respond(res,data.error==='forbidden'?403:400,{code:String(data.error).toUpperCase()});
    return respond(res,200,data);
  }catch(error){return fail(res,error);}
}
