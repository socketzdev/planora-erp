import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Pool} from 'pg';
import type {createAuth} from '../auth/auth';
import {authorizePlatform,recentPlatformMfa} from '../auth/platform-mfa';
import {prepareAuthBody} from '../auth/request-security';
import {createCompanyWriteProof} from './company-write-proof';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type Request=IncomingMessage&{params:{tenantId:string;companyId:string};body?:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(res:ServerResponse,status:number,data:object):void{
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(data));
}
function validBody(input:unknown):input is {approvalToken:string;confirmation:'ATIVAR EMPRESA'}{
  if(!input||typeof input!=='object'||Array.isArray(input))return false;
  const obj=input as Record<string,unknown>;
  return Object.keys(obj).length===2&&Object.hasOwn(obj,'approvalToken')&&Object.hasOwn(obj,'confirmation')
    &&typeof obj.approvalToken==='string'&&uuid.test(obj.approvalToken)
    &&obj.confirmation==='ATIVAR EMPRESA';
}
export async function approveCompanyActivation(
 req:Request,res:ServerResponse,service:Service,pool:Pool|null,trustedOrigin:string
):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  const access=await authorizePlatform(req,res,service,'platform.companies.activate');
  if(!access){req.resume();return;}
  if(!recentPlatformMfa(access.proofExpiresAt)){
    req.resume();return respond(res,428,{code:'MFA_RECENT_REQUIRED'});
  }
  if(req.headers['x-planora-actor']!==access.session.user.id){req.resume();return respond(res,403,{code:'ACTOR_CHANGED'});}
  const key=req.headers['idempotency-key'];
  if(typeof key!=='string'||!uuid.test(key)){req.resume();return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'});}
  const {tenantId,companyId}=req.params;
  if(!uuid.test(tenantId)||!uuid.test(companyId)){req.resume();return respond(res,404,{code:'NOT_FOUND'});}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')){
    req.resume();return respond(res,415,{code:'INVALID_CONTENT_TYPE'});
  }
  if(!await prepareAuthBody(req,res))return;
  let body:unknown;
  try{body=JSON.parse(req.body??'') as unknown;}
  catch{return respond(res,400,{code:'INVALID_JSON'});}
  if(!validBody(body))return respond(res,400,{code:'INVALID_CONFIRMATION'});
  // O rollout é opt-in: nenhuma ativação é permitida em ambientes não homologados.
  if(process.env.PLATFORM_ACTIVATION_ENABLED!=='true')
    return respond(res,503,{code:'ACTIVATION_DISABLED'});
  const keyId=process.env.PLATFORM_WRITE_KEY_ID;
  if(!pool||!keyId||!uuid.test(keyId))return respond(res,503,{code:'WRITE_UNAVAILABLE'});
  const payload=JSON.stringify({
    tenantId:tenantId.toLowerCase(),companyId:companyId.toLowerCase(),
    approvalToken:body.approvalToken.toLowerCase(),confirmation:body.confirmation
  });
  const proof=createCompanyWriteProof({
    actor:access.session.user.id,session:access.session.session.id,
    grantId:access.grantId,mfaGeneration:access.mfaGeneration,roleState:access.roleState
  },payload,key.toLowerCase(),keyId.toLowerCase(),process.env.PLATFORM_WRITE_SECRET,'company.activate');
  if(!proof)return respond(res,503,{code:'WRITE_UNAVAILABLE'});
  try{
    const record=await pool.query<{result:Record<string,unknown>}>(
      'SELECT public.platform_company_activate($1,$2,$3) AS result',[proof.assertion,proof.signature,payload]);
    const result=record.rows[0]?.result;
    if(!result)return respond(res,503,{code:'WRITE_UNAVAILABLE'});
    const error=result.error;
    if(typeof error==='string'){
      const status=error==='NOT_FOUND'?404:error==='INVALID_CONFIRMATION'?400:409;
      return respond(res,status,{code:error});
    }
    if(result.status!=='active'||result.auditRecorded!==true||typeof result.replayed!=='boolean')
      return respond(res,503,{code:'WRITE_UNAVAILABLE'});
    return respond(res,200,result);
  }catch(error){
    const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
    const status=code==='42501'?403:code==='40001'||code==='55P03'?409:503;
    return respond(res,status,{code:status===403?'FORBIDDEN':status===409?'STATE_CONFLICT':'WRITE_UNAVAILABLE'});
  }
}
