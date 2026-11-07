import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from './auth';
import { authorizePlatform } from './platform-mfa';
import { prepareAuthBody } from './request-security';
import { createCompanyWriteProof } from '../platform/company-write-proof';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage & {params:{sessionId:string};body:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(res:ServerResponse,status:number,value:object):void {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(value));
}

export async function revokePlatformSession(req:Request,res:ServerResponse,service:Service,controlPool:Pool | null,trustedOrigin:string):Promise<void> {
  if (req.headers.origin!==trustedOrigin) {req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const access=await authorizePlatform(req,res,service,'platform.sessions.manage');
  if (!access) {req.resume();return;}
  const actor=access.session.user.id,executor=access.session.session.id,target=req.params.sessionId;
  if (req.headers['x-planora-actor']!==actor) {req.resume();return respond(res,403,{code:'ACTOR_CHANGED'});}
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(target)) {req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {req.resume();return respond(res,415,{code:'INVALID_CONTENT_TYPE'});}
  if (!await prepareAuthBody(req,res)) return;
  let body:unknown;
  try {body=JSON.parse(req.body) as unknown;} catch {return respond(res,400,{code:'INVALID_JSON'});}
  if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==0) return respond(res,400,{code:'INVALID_REQUEST'});
  const current=await authorizePlatform(req,res,service,'platform.sessions.manage');
  if (!current) return;
  if (current.session.user.id!==actor || current.session.session.id!==executor) return respond(res,403,{code:'ACTOR_CHANGED'});
  const keyId=process.env.PLATFORM_WRITE_KEY_ID,secret=process.env.PLATFORM_WRITE_SECRET;
  if (!controlPool || !keyId || !uuid.test(keyId) || !secret) return respond(res,503,{code:'UNAVAILABLE'});
  const payload=JSON.stringify({targetSessionId:target});
  const proof=createCompanyWriteProof({actor,session:executor,grantId:current.grantId,mfaGeneration:current.mfaGeneration,roleState:current.roleState},payload,randomUUID(),keyId.toLowerCase(),secret,'platform.session.revoke',current.proofExpiresAt);
  if (!proof) return respond(res,503,{code:'UNAVAILABLE'});
  try {
    const result=await controlPool.query<{state:string}>('SELECT public.platform_session_revoke($1,$2,$3) AS state',[proof.assertion,proof.signature,payload]);
    const state=result.rows[0]?.state;
    if (state==='not_found') return respond(res,404,{code:'NOT_FOUND'});
    if (state==='revoked_current' || state==='revoked_other') return respond(res,200,{current:state==='revoked_current'});
    return respond(res,503,{code:'UNAVAILABLE'});
  } catch (error) {
    const code=error && typeof error==='object' && 'code' in error ? error.code : '';
    return respond(res,code==='42501'?403:code==='55P03'?409:503,{code:code==='42501'?'FORBIDDEN':code==='55P03'?'SESSION_BUSY':'UNAVAILABLE'});
  }
}
