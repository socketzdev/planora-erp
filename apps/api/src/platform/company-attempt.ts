import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { createCompanyWriteProof } from './company-write-proof';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & {params:{kind:string;key:string}};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(res:ServerResponse,status:number,body:object):void {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify(body));
}

export async function companyAttempt(req:Request,res:ServerResponse,service:Service,controlPool:Pool | null,trustedOrigin:string):Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res,403,{code:'FORBIDDEN_ORIGIN'}); }
  const {kind,key} = req.params;
  if (!['create','update'].includes(kind) || !uuid.test(key)) { req.resume(); return respond(res,400,{code:'INVALID_REQUEST'}); }
  const access = await authorizePlatform(req,res,service,kind==='create' ? 'platform.companies.create' : 'platform.companies.edit');
  if (!access) { req.resume(); return; }
  if (req.headers['x-planora-actor'] !== access.session.user.id) { req.resume(); return respond(res,403,{code:'ACTOR_CHANGED'}); }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res,415,{code:'INVALID_CONTENT_TYPE'}); }
  if (!await prepareAuthBody(req,res)) return;
  let body:unknown;
  try { body=JSON.parse((req as Request & {body:string}).body) as unknown; } catch { return respond(res,400,{code:'INVALID_JSON'}); }
  if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==1 || !('action' in body) || (body.action!=='status' && body.action!=='cancel')) return respond(res,400,{code:'INVALID_REQUEST'});
  const keyId=process.env.PLATFORM_WRITE_KEY_ID, secret=process.env.PLATFORM_WRITE_SECRET;
  if (!controlPool || !keyId || !uuid.test(keyId) || !secret) return respond(res,503,{code:'UNAVAILABLE'});
  const payload=JSON.stringify({kind,key:key.toLowerCase(),operation:body.action});
  const proof=createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,grantId:access.grantId,mfaGeneration:access.mfaGeneration,roleState:access.roleState},payload,key.toLowerCase(),keyId.toLowerCase(),secret,'company.attempt');
  if (!proof) return respond(res,503,{code:'UNAVAILABLE'});
  try {
    const result=await controlPool.query<{result:{state:string;tenantId?:string;companyId?:string;version?:number}}>('SELECT public.platform_company_attempt($1,$2,$3) AS result',[proof.assertion,proof.signature,payload]);
    const value=result.rows[0]?.result;
    if (!value || !['unknown','cancelled','completed'].includes(value.state)) throw new Error('invalid result');
    if (value.state==='completed' && (!value.tenantId || !value.companyId || (kind==='update' && typeof value.version!=='number'))) throw new Error('invalid result');
    return respond(res,200,value);
  } catch (error) {
    const code=error && typeof error==='object' && 'code' in error ? error.code : '';
    return respond(res,code==='42501' ? 403 : 503,{code:code==='42501' ? 'FORBIDDEN' : 'UNAVAILABLE'});
  }
}
