import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyPassword } from 'better-auth/crypto';
import type { createAuth } from './auth';
import { userFor, accessHandled, respond } from './tenant-context';
import { clientIp, prepareAuthBody } from './request-security';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Identity={userId:string;sessionId:string};
const cookieName='planora_passkey_stepup_v1';
const lifetime=300000;
const privileged=new Set([
  '/api/auth/passkey/generate-register-options',
  '/api/auth/passkey/verify-registration',
  '/api/auth/passkey/delete-passkey',
  '/api/auth/passkey/update-passkey',
]);
function key():string|null{
  const value=process.env.BETTER_AUTH_SECRET;
  return value&&value.length>=32?value:null;
}
function signature(expires:number,actor:Identity,secret:string):Buffer{
  return createHmac('sha256',secret).update(JSON.stringify([
    'planora-passkey-stepup-v1',expires,actor.userId,actor.sessionId,
  ])).digest();
}
export function makePasskeyProof(actor:Identity,secret:string,now=Date.now()):string{
  const expires=now+lifetime;
  return expires+'.'+signature(expires,actor,secret).toString('base64url');
}
export function validPasskeyProof(value:unknown,actor:Identity,secret:string,now=Date.now()):boolean{
  if(typeof value!=='string')return false;
  const match=/^([0-9]{13})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if(!match)return false;
  const expires=Number(match[1]);
  if(!Number.isSafeInteger(expires)||expires<=now||expires>now+lifetime)return false;
  const got=Buffer.from(match[2],'base64url'),expected=signature(expires,actor,secret);
  return got.length===expected.length&&got.toString('base64url')===match[2]&&timingSafeEqual(got,expected);
}
function readProof(req:IncomingMessage):string|null{
  const values=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
  return values.length===1?values[0].slice(cookieName.length+1):null;
}
function reject(res:ServerResponse,status:number,code:string):false{
  respond(res,status,{code});return false;
}
async function actorFor(req:IncomingMessage,res:ServerResponse,service:Service):Promise<Identity|null>{
  const result=await userFor(req,res,service);
  if(result===accessHandled)return null;
  if(!result){respond(res,401,{code:'UNAUTHENTICATED'});return null;}
  return {userId:result.userId,sessionId:result.sessionId};
}
async function allowedAttempt(service:Service,actor:Identity,req:IncomingMessage,secret:string):Promise<boolean>{
  const ip=clientIp(req.socket.remoteAddress,req.headers['x-planora-client-ip'],process.env.PLANORA_TRUSTED_PROXY_IP);
  if(!ip)return false;
  const rules:[string,string,number][]=[['user',actor.userId,5],['ip',ip,20]];
  for(const [scope,value,limit] of rules){
    const digest=createHmac('sha256',secret).update('passkey-stepup-'+scope+'\0'+value).digest('hex');
    const result=await service.identityPool.query<{attempts:number}>(
      "INSERT INTO public.planora_passkey_stepup_throttle(key,attempts,window_start) VALUES($1,1,clock_timestamp()) "+
      "ON CONFLICT(key) DO UPDATE SET "+
      "attempts=CASE WHEN planora_passkey_stepup_throttle.window_start<clock_timestamp()-interval '15 minutes' THEN 1 ELSE planora_passkey_stepup_throttle.attempts+1 END, "+
      "window_start=CASE WHEN planora_passkey_stepup_throttle.window_start<clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE planora_passkey_stepup_throttle.window_start END "+
      "RETURNING attempts",[digest]);
    if(result.rows[0].attempts>limit)return false;
  }
  return true;
}
export async function authorizePasskeyEnrollment(req:IncomingMessage,res:ServerResponse,service:Service|null):Promise<void>{
  if(!service?.passkeysConfigured)return respond(res,503,{code:'PASSKEY_DISABLED'});
  if(req.headers.origin!==process.env.WEB_ORIGIN)return respond(res,403,{code:'ORIGIN_DENIED'});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return respond(res,415,{code:'INVALID_CONTENT_TYPE'});
  try{
    const actor=await actorFor(req,res,service);if(!actor)return;
    if(!await prepareAuthBody(req,res))return;
    let parsed:unknown;
    try{parsed=JSON.parse((req as IncomingMessage&{body:string}).body) as unknown;}catch{}
    const input=parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as Record<string,unknown>:{};
    if(typeof input.password!=='string'||input.password.length<1||input.password.length>128)
      return respond(res,400,{code:'INVALID_PASSWORD'});
    const secret=key();if(!secret)return respond(res,503,{code:'PASSKEY_UNAVAILABLE'});
    if(!await allowedAttempt(service,actor,req,secret))return respond(res,429,{code:'TOO_MANY_ATTEMPTS'});
    const accounts=await service.identityPool.query<{password:string}>(
      "SELECT password FROM public.account WHERE \"userId\"=$1 AND \"providerId\"='credential' AND password IS NOT NULL ORDER BY \"createdAt\" DESC LIMIT 1",
      [actor.userId]);
    let verified=false;
    if(accounts.rows[0]?.password)try{verified=await verifyPassword({hash:accounts.rows[0].password,password:input.password});}catch{}
    if(!verified)return respond(res,403,{code:'PROOF_DENIED'});
    const secure=process.env.WEB_ORIGIN?.startsWith('https://');
    const cookie=cookieName+'='+makePasskeyProof(actor,secret)+'; Max-Age=300; Path=/api/auth/passkey; HttpOnly; SameSite=Strict'+(secure?'; Secure':'');
    res.setHeader('Set-Cookie',cookie);
    respond(res,200,{ok:true,expiresInSeconds:300});
  }catch{respond(res,503,{code:'UNAVAILABLE'});}
}
export async function guardPasskeyEnrollment(req:IncomingMessage,res:ServerResponse,service:Service|null,path:string):Promise<boolean>{
  if(!privileged.has(path))return true;
  if(!service?.passkeysConfigured)return reject(res,404,'PASSKEY_DISABLED');
  try{
    if(req.method!=='GET'&&req.headers.origin!==process.env.WEB_ORIGIN)return reject(res,403,'ORIGIN_DENIED');
    if(req.method==='GET'&&req.headers['sec-fetch-site']==='cross-site')return reject(res,403,'ORIGIN_DENIED');
    const actor=await actorFor(req,res,service);if(!actor)return false;
    const secret=key();
    if(!secret||!validPasskeyProof(readProof(req),actor,secret))return reject(res,403,'PASSKEY_STEPUP_REQUIRED');
    return true;
  }catch{return reject(res,503,'UNAVAILABLE');}
}
