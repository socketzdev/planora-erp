import type { IncomingMessage,ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';

type Service=NonNullable<ReturnType<typeof createAuth>>;
function respond(res:ServerResponse,status:number,body:object):void {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(body));
}
export async function platformOperations(req:IncomingMessage,res:ServerResponse,service:Service,controlPool:Pool|null):Promise<void>{
  const access=await authorizePlatform(req,res,service,'platform.companies.read');
  if (!access) return;
  if (!controlPool) return respond(res,503,{code:'UNAVAILABLE'});
  const params=new URL(req.url??'/','http://localhost').searchParams;
  const limit=params.get('limit')??'50';
  if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(limit)) return respond(res,400,{code:'INVALID_QUERY'});
  try {
    const result=await controlPool.query<{snapshot:unknown}>(
      'SELECT public.platform_operations_snapshot($1,$2,$3,$4,$5,$6) AS snapshot',
      [access.session.user.id,access.session.session.id,access.grantId,access.mfaGeneration,access.roleState,Number(limit)]);
    if (!result.rows[0]?.snapshot) throw new Error('empty platform operations snapshot');
    return respond(res,200,result.rows[0].snapshot as object);
  } catch(error){
    const code=error && typeof error==='object' && 'code' in error ? String(error.code):'';
    const status=code==='42501'?403:code==='22023'?400:503;
    return respond(res,status,{code:status===403?'FORBIDDEN':status===400?'INVALID_QUERY':'UNAVAILABLE'});
  }
}
