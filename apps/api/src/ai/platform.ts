import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Pool} from 'pg';
import type {createAuth} from '../auth/auth';
import {authorizePlatform} from '../auth/platform-mfa';
import {respond} from '../auth/tenant-context';
import {readJson,onlyKeys} from '../food/session-shared';
import {containsSensitiveInput,parseAIInput} from './contract';
import {planSkills,sourceLabels} from './skills';
import {GeminiError,generateGemini} from './gemini';

type Service=NonNullable<ReturnType<typeof createAuth>>;
type OperationsSnapshot={
  serverTime?:string;
  summary?:Record<string,unknown>;
  jobs?:{companyName?:string;tenantStatus?:string;state?:string;attempts?:number;steps?:{step?:string;state?:string}[]}[];
};
const inFlight=new Set<string>();
export function sanitizeOps(value:OperationsSnapshot):Record<string,unknown>{
  const summary:Record<string,number>={};
  const allowed=['companies','activeCompanies','pendingCompanies','jobs','queued','running','retryWait','blocked','failed','completed'];
  for(const key of allowed){
    const number=value.summary?.[key];
    if(typeof number==='number'&&Number.isSafeInteger(number)&&number>=0)summary[key]=number;
  }
  const jobs=(Array.isArray(value.jobs)?value.jobs:[]).slice(0,25).map(job=>({
    company:typeof job.companyName==='string'?job.companyName.slice(0,100):'Empresa não identificada',
    state:typeof job.state==='string'?job.state.slice(0,32):'unknown',
    tenantStatus:typeof job.tenantStatus==='string'?job.tenantStatus.slice(0,32):'unknown',
    steps:Array.isArray(job.steps)?job.steps.slice(0,8).map(s=>({
      stage:typeof s.step==='string'?s.step.slice(0,36):'unknown',
      status:typeof s.state==='string'?s.state.slice(0,36):'unknown'
    })):[]
  }));
  return {asOf:value.serverTime??null,scope:'Superadmin, somente leitura',
    summary,provisioningJobsSample:jobs,sampleLimit:25,
    note:'Contagens administrativas, sem cobrar clientes. Estado do contrato manual não confirma pagamento ou licença ativa.'};
}

export async function platformAIChat(req:IncomingMessage,res:ServerResponse,service:Service,controlPool:Pool|null,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  let key:string|null=null;
  let acquired=false;
  try{
    const access=await authorizePlatform(req,res,service,'platform.companies.read');
    if(!access){req.resume();return;}
    const body=await readJson(req,res);
    if(!body)return;
    if(!onlyKeys(body,['message','history','consent']))return respond(res,400,{code:'INVALID_INPUT'});
    if(body.consent!==true)return respond(res,400,{code:'AI_CONSENT_REQUIRED'});
    const input=parseAIInput(body);
    if(!input)return respond(res,400,{code:'INVALID_INPUT'});
    if(containsSensitiveInput(input))return respond(res,422,{code:'AI_SENSITIVE_INPUT'});
    if(!controlPool)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    const apiKey=process.env.GEMINI_API_KEY;
    if(!apiKey||apiKey.length<12)return respond(res,503,{code:'AI_NOT_CONFIGURED'});
    key=access.session.user.id;
    if(inFlight.has(key)||inFlight.size>=3)return respond(res,429,{code:'AI_BUSY'});
    inFlight.add(key);acquired=true;
    // Leitura já usa MFA, permissão interna e papel planora_control sem SELECT direto.
    const values=[key,access.session.session.id,access.grantId,access.mfaGeneration,access.roleState];
    const rows=await controlPool.query<{snapshot:OperationsSnapshot}>(
      'SELECT public.platform_operations_snapshot($1,$2,$3,$4,$5,$6) AS snapshot',
      [...values,25]);
    if(!rows.rows[0]?.snapshot)return respond(res,503,{code:'AI_DATA_UNAVAILABLE'});
    const available=sanitizeOps(rows.rows[0].snapshot);
    const plan=planSkills(input.message,'platform','platform');
    const selected=new Set(plan.capabilities.map(cap=>cap.id));
    // Só enviar ao provedor os campos requisitados pelo plano aprovado.
    const context:Record<string,unknown>={
      asOf:available.asOf,scope:available.scope,note:available.note,approvedSkills:plan.capabilities
    };
    const evidence:string[]=[];
    if(selected.has('platform.companies.summary')){
      context.summary=available.summary;
      evidence.push('Indicadores agregados de empresas e jobs (Superadmin)');
    }
    if(selected.has('platform.provision.jobs')){
      context.provisioningJobsSample=available.provisioningJobsSample;
      context.sampleLimit=available.sampleLimit;
      evidence.push('Fila de provisionamento: até 25 jobs; amostra, não o histórico completo');
    }
    const quota=await controlPool.query<{remaining:number}>(
      'SELECT public.platform_ai_admit($1,$2,$3,$4,$5) AS remaining',values);
    const response=await generateGemini(input,context,{
      apiKey,model:process.env.GEMINI_MODEL,contextKind:'plataforma'
    });
    // Uma mudança administrativa pode revogar MFA/role durante a chamada remota.
    const still=await authorizePlatform(req,res,service,'platform.companies.read');
    if(!still)return;
    if(still.session.user.id!==access.session.user.id
      ||still.session.session.id!==access.session.session.id
      ||still.grantId!==access.grantId||still.mfaGeneration!==access.mfaGeneration
      ||still.roleState!==access.roleState)return respond(res,403,{code:'FORBIDDEN'});
    return respond(res,200,{
      answer:response.answer,model:response.model,role:'platform',readOnly:true,
      remainingToday:quota.rows[0]?.remaining??0,contextAsOf:context.asOf,
      sources:sourceLabels(plan),plan,evidence,
      tokenUsage:{promptTokens:response.inputTokens,responseTokens:response.outputTokens,totalTokens:response.totalTokens}
    });
  }catch(error){
    if(error instanceof GeminiError)return respond(res,error.status,{code:error.code});
    if(error&&typeof error==='object'&&'code'in error){
      const code=String(error.code);
      if(code==='P7001')return respond(res,429,{code:'AI_QUOTA_EXCEEDED'});
      if(code==='42501')return respond(res,403,{code:'FORBIDDEN'});
    }
    return respond(res,503,{code:'AI_UNAVAILABLE'});
  }finally{if(acquired&&key)inFlight.delete(key);}
}
