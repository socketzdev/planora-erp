import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Pool} from 'pg';
import type {createAuth} from '../auth/auth';
import {authorizePlatform} from '../auth/platform-mfa';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage&{params:{tenantId:string;companyId:string}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(res:ServerResponse,status:number,body:object):void{
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(body));
}

export async function activationReadiness(req:Request,res:ServerResponse,service:Service,pool:Pool|null):Promise<void>{
  const access=await authorizePlatform(req,res,service,'platform.companies.details.read');
  if(!access)return;
  const {tenantId,companyId}=req.params;
  if(!uuid.test(tenantId)||!uuid.test(companyId))return respond(res,404,{code:'NOT_FOUND'});
  if(!pool)return respond(res,503,{code:'UNAVAILABLE'});
  try{
    const row=await pool.query<{readiness:object|null}>(
      'SELECT public.platform_activation_readiness($1,$2,$3,$4,$5,$6,$7) AS readiness',
      [access.session.user.id,access.session.session.id,access.grantId,access.mfaGeneration,access.roleState,
        tenantId.toLowerCase(),companyId.toLowerCase()]);
    const readiness=row.rows[0]?.readiness;
    if(!readiness)return respond(res,404,{code:'NOT_FOUND'});
    return respond(res,200,{readiness});
  }catch(error){
    const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
    return respond(res,code==='42501'?403:503,{code:code==='42501'?'FORBIDDEN':'UNAVAILABLE'});
  }
}
