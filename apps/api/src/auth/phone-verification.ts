import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyPassword } from 'better-auth/crypto';
import type { PoolClient } from 'pg';
import type { createAuth } from './auth';
import { userFor, accessHandled, respond as json } from './tenant-context';
import { prepareAuthBody, clientIp } from './request-security';
import { normalizePhoneIdentifier } from './phone-login';
import {
  buildWhatsAppVerificationLink, createWhatsAppVerificationChallenge,
  extractSignedWhatsAppVerifications, hashWhatsAppVerificationChallenge,
  normalizeWhatsAppPhone, verifyMetaWhatsAppWebhook,
} from './whatsapp-inbound';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Identity = { userId: string; sessionId: string };
type Settings = { businessPhone: string; numberId: string; appSecret: string; verifyToken: string; challengeKey: string };
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function settings(): Settings | null {
  const businessPhone=normalizeWhatsAppPhone(process.env.PLANORA_WA_BUSINESS_PHONE);
  const numberId=process.env.PLANORA_WA_PHONE_NUMBER_ID ?? '';
  const appSecret=process.env.PLANORA_WA_APP_SECRET ?? '';
  const verifyToken=process.env.PLANORA_WA_VERIFY_TOKEN ?? '';
  const challengeKey=process.env.PLANORA_WA_CHALLENGE_KEY ?? '';
  if (!businessPhone || !/^[0-9]{4,32}$/.test(numberId) || appSecret.length<32
      || verifyToken.length<32 || challengeKey.length<32
      || new Set([appSecret,verifyToken,challengeKey,process.env.BETTER_AUTH_SECRET]).size!==4) return null;
  return {businessPhone,numberId,appSecret,verifyToken,challengeKey};
}
function hmac(key:string,domain:string,value:string):string{
  return createHmac('sha256',key).update(domain+'\\0'+value).digest('hex');
}
function sameSecret(a:string,b:string):boolean{
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}
async function signedIn(req:IncomingMessage,res:ServerResponse,service:Service):Promise<Identity|null>{
  const identity=await userFor(req,res,service);
  if(identity===accessHandled)return null;
  if(!identity){json(res,401,{code:'UNAUTHENTICATED'});return null;}
  return {userId:identity.userId,sessionId:identity.sessionId};
}
async function body(req:IncomingMessage,res:ServerResponse):Promise<Record<string,unknown>|null>{
  if(req.headers.origin!==process.env.WEB_ORIGIN){json(res,403,{code:'ORIGIN_DENIED'});return null;}
  if(!/^application\\/json(?:\\s*;|$)/i.test(req.headers['content-type']??'')){json(res,415,{code:'INVALID_CONTENT_TYPE'});return null;}
  if(!await prepareAuthBody(req,res))return null;
  try{
    const obj:unknown=JSON.parse((req as IncomingMessage&{body:string}).body);
    if(obj && typeof obj==='object' && !Array.isArray(obj))return obj as Record<string,unknown>;
  }catch{}
  json(res,400,{code:'INVALID_BODY'});
  return null;
}
function clientKey(req:IncomingMessage,key:string):string|null{
  const ip=clientIp(req.socket.remoteAddress,req.headers['x-planora-client-ip'],process.env.PLANORA_TRUSTED_PROXY_IP);
  return ip?hmac(key,'phone-verification-ip',ip):null;
}
async function throttle(service:Service,identity:Identity,ipKey:string,phone:string,key:string):Promise<boolean>{
  // Each rejected password also consumes the budget; all counters are atomic.
  const parts=[['user',identity.userId,5],['ip',ipKey,20],['phone',phone,8]] as const;
  for(const [kind,value,limit] of parts){
    const digest=hmac(key,'phone-proof-throttle-'+kind,value);
    const result=await service.identityPool.query<{attempts:number}>(`INSERT INTO public.planora_phone_proof_throttle(key,attempts,window_start) VALUES($1,1,clock_timestamp())
      ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN planora_phone_proof_throttle.window_start<clock_timestamp()-interval '15 minutes' THEN 1 ELSE planora_phone_proof_throttle.attempts+1 END,
        window_start=CASE WHEN planora_phone_proof_throttle.window_start<clock_timestamp()-interval '15 minutes' THEN clock_timestamp() ELSE planora_phone_proof_throttle.window_start END
      RETURNING attempts`,[digest]);
    if(result.rows[0].attempts>limit)return false;
  }
  return true;
}
async function activeSession(client:PoolClient,identity:Identity):Promise<boolean>{
  const result=await client.query('SELECT 1 FROM public.session WHERE id=$1 AND "userId"=$2 AND "expiresAt">clock_timestamp() FOR SHARE',[identity.sessionId,identity.userId]);
  return Boolean(result.rowCount);
}

export async function phoneProofStatus(req:IncomingMessage,res:ServerResponse,service:Service|null):Promise<void>{
  if(!service)return json(res,503,{code:'AUTH_UNAVAILABLE'});
  try{
    const identity=await signedIn(req,res,service);if(!identity)return;
    const config=settings();
    const [user,attempt]=await Promise.all([
      service.identityPool.query<{phoneNumber:string|null;phoneNumberVerified:boolean}>('SELECT "phoneNumber","phoneNumberVerified" FROM public."user" WHERE id=$1',[identity.userId]),
      service.identityPool.query<{id:string;phone:string;expires_at:Date;verified_at:Date|null;consumed_at:Date|null}>(
        'SELECT id,phone,expires_at,verified_at,consumed_at FROM public.planora_phone_verification WHERE user_id=$1 AND session_id=$2 ORDER BY created_at DESC LIMIT 1',
        [identity.userId,identity.sessionId])
    ]);
    const pending=attempt.rows[0];
    json(res,200,{enabled:config!==null,phone:user.rows[0]?.phoneNumberVerified?user.rows[0].phoneNumber:null,
      pending:pending&&!pending.consumed_at&&pending.expires_at.getTime()>Date.now()
        ?{id:pending.id,phone:pending.phone,confirmed:Boolean(pending.verified_at),expiresAt:pending.expires_at.toISOString()}:null});
  }catch{json(res,503,{code:'UNAVAILABLE'});}
}
export async function phoneProofStart(req:IncomingMessage,res:ServerResponse,service:Service|null):Promise<void>{
  const config=settings();if(!service||!config)return json(res,503,{code:'WHATSAPP_NOT_CONFIGURED'});
  try{
    const identity=await signedIn(req,res,service);if(!identity)return;
    const data=await body(req,res);if(!data)return;
    const phone=normalizePhoneIdentifier(data.phone);
    const password=data.password;
    if(!phone || typeof password!=='string'||password.length<1||password.length>128){
      json(res,400,{code:'INVALID_INPUT'});return;
    }
    const ipKey=clientKey(req,config.challengeKey);
    if(!ipKey)return json(res,503,{code:'UNAVAILABLE'});
    if(!await throttle(service,identity,ipKey,phone,config.challengeKey))
      return json(res,429,{code:'TOO_MANY_ATTEMPTS'});
    const credentials=await service.identityPool.query<{password:string}>(`SELECT password FROM public.account
      WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL ORDER BY "createdAt" DESC LIMIT 1`,[identity.userId]);
    let valid=false;
    if(credentials.rows[0]?.password)try{valid=await verifyPassword({hash:credentials.rows[0].password,password});}catch{}
    if(!valid)return json(res,403,{code:'PROOF_DENIED'});
    const challenge=createWhatsAppVerificationChallenge();
    const digest=hashWhatsAppVerificationChallenge(challenge,config.challengeKey);
    const link=buildWhatsAppVerificationLink(config.businessPhone,challenge);
    if(!digest||!link)return json(res,503,{code:'UNAVAILABLE'});
    const id=randomUUID(),client=await service.identityPool.connect();
    try{
      await client.query('BEGIN');
      if(!await activeSession(client,identity))throw Error('SESSION_EXPIRED');
      const account=await client.query<{phoneNumberVerified:boolean}>('SELECT "phoneNumberVerified" FROM public."user" WHERE id=$1 FOR UPDATE',[identity.userId]);
      if(account.rows[0]?.phoneNumberVerified)throw Error('PHONE_ALREADY_VERIFIED');
      const claimed=await client.query('SELECT 1 FROM public."user" WHERE "phoneNumber"=$1 AND id<>$2 LIMIT 1',[phone,identity.userId]);
      if(claimed.rowCount)throw Error('PHONE_UNAVAILABLE');
      const recent=await client.query<{count:number}>(`SELECT count(*)::int AS count FROM public.planora_phone_verification
        WHERE (user_id=$1 OR phone=$2 OR ip_key=$3) AND created_at>clock_timestamp()-interval '15 minutes'`,
        [identity.userId,phone,ipKey]);
      if(recent.rows[0].count>=5)throw Error('TOO_MANY_ATTEMPTS');
      await client.query('UPDATE public.planora_phone_verification SET consumed_at=clock_timestamp() WHERE user_id=$1 AND consumed_at IS NULL',[identity.userId]);
      await client.query(`INSERT INTO public.planora_phone_verification
        (id,user_id,session_id,phone,challenge_hash,ip_key,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()+interval '5 minutes')`,
        [id,identity.userId,identity.sessionId,phone,digest,ipKey]);
      await client.query('COMMIT');
    }catch(error){
      await client.query('ROLLBACK').catch(()=>{});
      if(error instanceof Error && ['PHONE_ALREADY_VERIFIED','PHONE_UNAVAILABLE','TOO_MANY_ATTEMPTS'].includes(error.message)){
        json(res,error.message==='TOO_MANY_ATTEMPTS'?429:409,{code:error.message});return;
      }
      throw error;
    }finally{client.release();}
    // URL is short-lived, only returned to the authenticated session, never persisted.
    json(res,200,{id,url:link,phone,expiresInSeconds:300});
  }catch{json(res,503,{code:'UNAVAILABLE'});}
}
export async function phoneProofFinish(req:IncomingMessage,res:ServerResponse,service:Service|null,action:'finish'|'cancel'):Promise<void>{
  if(!service)return json(res,503,{code:'AUTH_UNAVAILABLE'});
  try{
    const identity=await signedIn(req,res,service);if(!identity)return;
    const data=await body(req,res);if(!data)return;
    if(typeof data.id!=='string'||!idPattern.test(data.id))return json(res,400,{code:'INVALID_INPUT'});
    const client=await service.identityPool.connect();
    try{
      await client.query('BEGIN');
      if(!await activeSession(client,identity))throw Error('SESSION_EXPIRED');
      const result=await client.query<{phone:string;verified_at:Date|null;consumed_at:Date|null;expires_at:Date}>(`SELECT phone,verified_at,consumed_at,expires_at FROM public.planora_phone_verification
        WHERE id=$1 AND user_id=$2 AND session_id=$3 FOR UPDATE`,[data.id,identity.userId,identity.sessionId]);
      const proof=result.rows[0];
      if(!proof||proof.consumed_at)throw Error('PROOF_NOT_FOUND');
      if(action==='finish'){
        if(!proof.verified_at||proof.expires_at.getTime()<=Date.now())throw Error('PROOF_INCOMPLETE');
        const updated=await client.query(`UPDATE public."user" SET "phoneNumber"=$1,"phoneNumberVerified"=true,"updatedAt"=clock_timestamp()
          WHERE id=$2 AND "phoneNumberVerified"=false`,[proof.phone,identity.userId]);
        if(updated.rowCount!==1)throw Error('PHONE_ALREADY_VERIFIED');
      }
      await client.query('UPDATE public.planora_phone_verification SET consumed_at=clock_timestamp() WHERE id=$1',[data.id]);
      await client.query('COMMIT');
      json(res,200,{ok:true});
    }catch(error){
      await client.query('ROLLBACK').catch(()=>{});
      if(error instanceof Error && ['PROOF_INCOMPLETE','PROOF_NOT_FOUND','PHONE_ALREADY_VERIFIED'].includes(error.message))
        return json(res,409,{code:error.message});
      if(error && typeof error==='object' && 'code' in error && error.code==='23505')
        return json(res,409,{code:'PHONE_UNAVAILABLE'});
      throw error;
    }finally{client.release();}
  }catch{json(res,503,{code:'UNAVAILABLE'});}
}

export function phoneWebhookChallenge(req:IncomingMessage,res:ServerResponse):void{
  const cfg=settings();
  const u=new URL(req.url??'/', 'http://localhost');
  const mode=u.searchParams.get('hub.mode'),token=u.searchParams.get('hub.verify_token'),challenge=u.searchParams.get('hub.challenge');
  if(!cfg || mode!=='subscribe'||!token||!sameSecret(token,cfg.verifyToken)
    ||!challenge || challenge.length>1024){res.writeHead(403).end();return;}
  res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}).end(challenge);
}
async function rawBody(req:IncomingMessage,res:ServerResponse):Promise<Buffer|null>{
  if(!/^application\\/json(?:\\s*;|$)/i.test(req.headers['content-type']??'')){res.writeHead(415).end();return null;}
  const n=Number(req.headers['content-length']??0);
  if(n>65536){res.writeHead(413).end();req.resume();return null;}
  return new Promise(resolve=>{
    const chunks:Buffer[]=[];let size=0,done=false;
    const finish=(status:number|null)=>{
      if(done)return;done=true;clearTimeout(timer);req.off('data',onData);req.off('end',onEnd);req.off('error',onError);req.off('aborted',onError);
      if(status!==null){res.writeHead(status,{connection:'close'}).end();req.resume();resolve(null);}
      else resolve(Buffer.concat(chunks));
    };
    const onData=(x:Buffer|string)=>{const b=Buffer.isBuffer(x)?x:Buffer.from(x);size+=b.length;if(size>65536)finish(413);else chunks.push(b);};
    const onEnd=()=>finish(null),onError=()=>finish(400);
    const timer=setTimeout(()=>finish(408),10000);
    req.on('data',onData);req.once('end',onEnd);req.once('error',onError);req.once('aborted',onError);
  });
}
export async function phoneWebhookReceive(req:IncomingMessage,res:ServerResponse,service:Service|null):Promise<void>{
  const cfg=settings();if(!cfg||!service){res.writeHead(503).end();return;}
  const raw=await rawBody(req,res);if(!raw)return;
  const sig=req.headers['x-hub-signature-256'];
  if(!verifyMetaWhatsAppWebhook(raw,sig,cfg.appSecret)){res.writeHead(403).end();return;}
  const proofs=extractSignedWhatsAppVerifications(raw,sig,cfg.appSecret,cfg.numberId,cfg.challengeKey);
  try{
    for(const proof of proofs){
      const client=await service.identityPool.connect();
      try{
        await client.query('BEGIN');
        const match=await client.query<{id:string}>(`SELECT id FROM public.planora_phone_verification
          WHERE phone=$1 AND challenge_hash=$2 AND consumed_at IS NULL
          AND verified_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`,
          [proof.senderPhoneE164,proof.challengeHash]);
        if(match.rowCount){
          const digest=hmac(cfg.challengeKey,'meta-message',proof.messageId);
          const inserted=await client.query('INSERT INTO public.planora_phone_webhook_dedup(message_hash) VALUES($1) ON CONFLICT DO NOTHING RETURNING message_hash',[digest]);
          if(inserted.rowCount)await client.query('UPDATE public.planora_phone_verification SET verified_at=clock_timestamp() WHERE id=$1',[match.rows[0].id]);
        }
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally{client.release();}
    }
    res.writeHead(200).end('EVENT_RECEIVED');
  }catch{res.writeHead(503).end();}
}
