import { randomUUID } from 'node:crypto';
import type { IncomingMessage,ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { createCompanyWriteProof } from './company-write-proof';

type Service=NonNullable<ReturnType<typeof createAuth>>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type PlanInput={
  id:string|null;code:string;name:string;description:string;priceCents:number;
  billingPeriod:'monthly'|'yearly';state:'draft'|'published'|'archived';expectedVersion:number;
};
function send(res:ServerResponse,status:number,payload:object):void{
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(payload));
}
const errorCode=(error:unknown)=>error&&typeof error==='object'&&'code' in error?String(error.code):'';
export function validatePlan(input:unknown):PlanInput|null{
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const data=input as Record<string,unknown>;
  const fields=['id','code','name','description','priceCents','billingPeriod','state','expectedVersion'];
  if(Object.keys(data).length!==fields.length||fields.some(key=>!Object.hasOwn(data,key)))return null;
  if(!(data.id===null||(typeof data.id==='string'&&uuid.test(data.id))))return null;
  if(typeof data.code!=='string'||data.code.length<2||data.code.length>40
    ||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.code))return null;
  if(typeof data.name!=='string'||data.name.trim().length<2||data.name.trim().length>80
    ||/[\x00-\x1f\x7f]/.test(data.name))return null;
  if(typeof data.description!=='string'||data.description.length>500||/[\x00-\x1f\x7f]/.test(data.description))return null;
  if(typeof data.priceCents!=='number'||!Number.isSafeInteger(data.priceCents)||data.priceCents<0||data.priceCents>100000000)return null;
  if(data.billingPeriod!=='monthly'&&data.billingPeriod!=='yearly')return null;
  if(!['draft','published','archived'].includes(String(data.state)))return null;
  if(typeof data.expectedVersion!=='number'||!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion<0||data.expectedVersion>999999999)return null;
  if(data.id===null&&data.expectedVersion!==0)return null;
  return {
    id:typeof data.id==='string'?data.id.toLowerCase():null,
    code:data.code,name:data.name.trim(),description:data.description,
    priceCents:data.priceCents,billingPeriod:data.billingPeriod,
    state:data.state as PlanInput['state'],expectedVersion:data.expectedVersion,
  };
}
export async function readCommercialPlans(req:IncomingMessage,res:ServerResponse,service:Service,pool:Pool|null):Promise<void>{
  const access=await authorizePlatform(req,res,service,'platform.commercial.read');
  if(!access)return;
  if(!pool)return send(res,503,{code:'UNAVAILABLE'});
  try{
    const result=await pool.query<{snapshot:unknown}>(
      'SELECT public.platform_plan_snapshot($1,$2,$3,$4,$5) AS snapshot',
      [access.session.user.id,access.session.session.id,access.grantId,access.mfaGeneration,access.roleState]);
    const snapshot=result.rows[0]?.snapshot;
    if(!snapshot||typeof snapshot!=='object')throw new Error('invalid snapshot');
    send(res,200,snapshot);
  }catch(error){const status=errorCode(error)==='42501'?403:503;send(res,status,{code:status===403?'FORBIDDEN':'UNAVAILABLE'});}
}
export async function saveCommercialPlan(req:IncomingMessage,res:ServerResponse,service:Service,pool:Pool|null,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return send(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const access=await authorizePlatform(req,res,service,'platform.commercial.manage');
  if(!access){req.resume();return;}
  if(req.headers['x-planora-actor']!==access.session.user.id){req.resume();return send(res,403,{code:'ACTOR_CHANGED'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return send(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')){req.resume();return send(res,415,{code:'INVALID_CONTENT_TYPE'});}
  if(!await prepareAuthBody(req,res))return;
  let raw:unknown;
  try{raw=JSON.parse((req as IncomingMessage&{body:string}).body) as unknown;}
  catch{return send(res,400,{code:'INVALID_JSON'});}
  const input=validatePlan(raw);
  if(!input)return send(res,400,{code:'INVALID_PLAN'});
  const keyId=process.env.PLATFORM_WRITE_KEY_ID,secret=process.env.PLATFORM_WRITE_SECRET;
  if(!pool||!keyId||!uuid.test(keyId))return send(res,503,{code:'WRITE_UNAVAILABLE'});
  const payload=JSON.stringify(input);
  const proof=createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,
    grantId:access.grantId,mfaGeneration:access.mfaGeneration,roleState:access.roleState},
    payload,key.toLowerCase(),keyId.toLowerCase(),secret,'commercial.plan.save');
  if(!proof)return send(res,503,{code:'WRITE_UNAVAILABLE'});
  try{
    const row=(await pool.query<{result:{error?:string;plan?:object;replayed?:boolean}}>(
      'SELECT public.platform_plan_save($1,$2,$3) AS result',
      [proof.assertion,proof.signature,payload])).rows[0]?.result;
    if(!row)throw new Error('no result');
    if(row.error){
      const status=row.error==='NOT_FOUND'?404:['VERSION_CONFLICT','PLAN_CONFLICT','IDEMPOTENCY_CONFLICT'].includes(row.error)?409:400;
      return send(res,status,{code:row.error});
    }
    if(!row.plan||typeof row.replayed!=='boolean')throw new Error('invalid plan result');
    send(res,row.replayed?200:input.id?200:201,row);
  }catch(error){
    const code=errorCode(error),status=code==='42501'?403:code==='23505'?409:code==='22023'?400:503;
    send(res,status,{code:status===403?'FORBIDDEN':status===409?'PLAN_CONFLICT':status===400?'INVALID_PLAN':'WRITE_UNAVAILABLE'});
  }
}
