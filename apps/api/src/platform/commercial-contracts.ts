import type { IncomingMessage,ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { createCompanyWriteProof } from './company-write-proof';

type Service=NonNullable<ReturnType<typeof createAuth>>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Status='proposed'|'trial'|'manual'|'cancelled';
type AssignInput={
  tenantId:string;companyId:string;planId:string;status:Status;trialDays:number|null;expectedVersion:number;
};
const errorCode=(e:unknown)=>e&&typeof e==='object'&&'code' in e?String(e.code):'';
function send(res:ServerResponse,status:number,body:object):void{
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(body));
}
export function validateContract(input:unknown):AssignInput|null{
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const data=input as Record<string,unknown>;
  const keys=['tenantId','companyId','planId','status','trialDays','expectedVersion'];
  if(Object.keys(data).length!==keys.length||keys.some(key=>!Object.hasOwn(data,key)))return null;
  for(const key of ['tenantId','companyId','planId'])if(typeof data[key]!=='string'||!uuid.test(data[key] as string))return null;
  if(!['proposed','trial','manual','cancelled'].includes(String(data.status)))return null;
  if(typeof data.expectedVersion!=='number'||!Number.isSafeInteger(data.expectedVersion)
    ||data.expectedVersion<0||data.expectedVersion>999999999)return null;
  if(data.status==='trial'){
    if(typeof data.trialDays!=='number'||!Number.isInteger(data.trialDays)||data.trialDays<1||data.trialDays>90)return null;
  } else if(data.trialDays!==null)return null;
  if(data.status==='cancelled'&&data.expectedVersion===0)return null;
  return {tenantId:(data.tenantId as string).toLowerCase(),companyId:(data.companyId as string).toLowerCase(),
    planId:(data.planId as string).toLowerCase(),status:data.status as Status,
    trialDays:data.trialDays as number|null,expectedVersion:data.expectedVersion};
}
export async function readCommercialContracts(req:IncomingMessage,res:ServerResponse,service:Service,pool:Pool|null):Promise<void>{
  const access=await authorizePlatform(req,res,service,'platform.commercial.read');
  if(!access)return;
  const raw=new URL(req.url??'/','http://localhost').searchParams.get('limit')??'100';
  if(!/^(?:[1-9]|[1-9][0-9]|100)$/.test(raw))return send(res,400,{code:'INVALID_QUERY'});
  if(!pool)return send(res,503,{code:'UNAVAILABLE'});
  try{
    const row=(await pool.query<{snapshot:unknown}>(
      'SELECT public.platform_contract_snapshot($1,$2,$3,$4,$5,$6) AS snapshot',
      [access.session.user.id,access.session.session.id,access.grantId,access.mfaGeneration,access.roleState,Number(raw)])).rows[0];
    if(!row?.snapshot||typeof row.snapshot!=='object')throw new Error('missing contract snapshot');
    send(res,200,row.snapshot as object);
  }catch(e){const code=errorCode(e),status=code==='42501'?403:code==='22023'?400:503;
    send(res,status,{code:status===403?'FORBIDDEN':status===400?'INVALID_QUERY':'UNAVAILABLE'});}
}
export async function saveCommercialContract(req:IncomingMessage,res:ServerResponse,service:Service,pool:Pool|null,origin:string):Promise<void>{
  if(req.headers.origin!==origin){req.resume();return send(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const access=await authorizePlatform(req,res,service,'platform.commercial.manage');
  if(!access){req.resume();return;}
  if(req.headers['x-planora-actor']!==access.session.user.id){req.resume();return send(res,403,{code:'ACTOR_CHANGED'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return send(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')){req.resume();return send(res,415,{code:'INVALID_CONTENT_TYPE'});}
  if(!await prepareAuthBody(req,res))return;
  let body:unknown;
  try{body=JSON.parse((req as IncomingMessage&{body:string}).body) as unknown;}
  catch{return send(res,400,{code:'INVALID_JSON'});}
  const data=validateContract(body);if(!data)return send(res,400,{code:'INVALID_CONTRACT'});
  const keyId=process.env.PLATFORM_WRITE_KEY_ID,secret=process.env.PLATFORM_WRITE_SECRET;
  if(!pool||!keyId||!uuid.test(keyId))return send(res,503,{code:'WRITE_UNAVAILABLE'});
  const payload=JSON.stringify(data);
  const proof=createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,
    grantId:access.grantId,mfaGeneration:access.mfaGeneration,roleState:access.roleState},payload,
    key.toLowerCase(),keyId.toLowerCase(),secret,'commercial.contract.assign');
  if(!proof)return send(res,503,{code:'WRITE_UNAVAILABLE'});
  try{
    const result=(await pool.query<{result:{error?:string;contract?:object;replayed?:boolean}}>(
      'SELECT public.platform_contract_assign($1,$2,$3) AS result',
      [proof.assertion,proof.signature,payload])).rows[0]?.result;
    if(!result)throw new Error('missing contract');
    if(result.error){
      const status=result.error==='COMPANY_NOT_FOUND'?404:['VERSION_CONFLICT','IDEMPOTENCY_CONFLICT'].includes(result.error)?409:
        result.error==='PLAN_UNAVAILABLE'?422:400;
      return send(res,status,{code:result.error});
    }
    if(!result.contract||typeof result.replayed!=='boolean')throw new Error('invalid contract');
    send(res,result.replayed?200:data.expectedVersion===0?201:200,result);
  }catch(e){const status=errorCode(e)==='42501'?403:errorCode(e)==='23505'?409:503;
    send(res,status,{code:status===403?'FORBIDDEN':status===409?'VERSION_CONFLICT':'WRITE_UNAVAILABLE'});}
}
