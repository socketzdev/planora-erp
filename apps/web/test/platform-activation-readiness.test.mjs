import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validActivationReadiness,getActivationReadiness,approveActivation,ActivationReadinessError,blockerLabels} from '../src/platform-activation-readiness.mjs';

const tenant=randomUUID(),company=randomUUID();
const sample={approvalToken:randomUUID(),readyForManualApproval:false,requiresExplicitApproval:true,tenantStatus:'pending',readOnly:true,
 commercialState:'none',financialProof:'not_verified',checkedAt:'2026-11-13T12:00:00Z',
 checks:{profile:false,workerValidated:false,ownerAccepted:false,eligibleContract:false,jobAwaitingApproval:false},
 blockers:['PROFILE_INCOMPLETE','PROVISION_JOB_NOT_READY','VALIDATION_NOT_COMPLETED','OWNER_NOT_ACCEPTED','ELIGIBLE_CONTRACT_REQUIRED']};
const mock=(data,status=200)=>{
 const calls=[];return {calls,fetcher:async(url,options)=>{calls.push({url,options});return {ok:status<400,status,json:async()=>data};}};
};
test('pré-ativação: contrato manual não implica pagamento, e consulta é somente leitura',async()=>{
 const {fetcher,calls}=mock({readiness:sample});
 const result=await getActivationReadiness(fetcher,tenant,company);
 assert.equal(result.financialProof,'not_verified');
 assert.equal(result.requiresExplicitApproval,true);
 assert.equal(calls[0].options.method,'GET');
 assert.equal(calls[0].options.credentials,'include');
 assert.equal(calls[0].options.cache,'no-store');
 assert.match(calls[0].url,/activation-readiness$/);
 for(const blocker of result.blockers)assert.ok(blockerLabels[blocker].length>10);
});
test('cliente fecha acesso em JSON com ready forçado, blockers inventados e fonte inconsistente',async()=>{
 for(const value of [
   {...sample,readyForManualApproval:true},
   {...sample,blockers:['UNKNOWN']},
   {...sample,readOnly:false},
   {...sample,financialProof:'paid'},
   {...sample,checks:{...sample.checks,ownerAccepted:'yes'}},
   {...sample,commercialState:'gateway'},
   {...sample,checkedAt:'bad'}
 ]){
   assert.equal(validActivationReadiness(value),false);
   const {fetcher}=mock({readiness:value});
   await assert.rejects(getActivationReadiness(fetcher,tenant,company),error=>error.code==='INVALID_RESPONSE');
 }
});
test('somente snapshot completo permite estado de aprovação manual, nunca ativação automática',()=>{
 const full={...sample,readyForManualApproval:true,blockers:[],commercialState:'manual',
 checks:{profile:true,workerValidated:true,ownerAccepted:true,eligibleContract:true,jobAwaitingApproval:true}};
 assert.equal(validActivationReadiness(full),true);
 assert.equal(validActivationReadiness({...full,checks:{...full.checks,ownerAccepted:false}}),false);
});
test('erros de permissão, MFA e sessão são preservados ao consumidor',async()=>{
 for(const [status,code] of [[401,'UNAUTHENTICATED'],[403,'FORBIDDEN'],[428,'MFA_REQUIRED'],[503,'UNAVAILABLE']]){
  const {fetcher}=mock({code},status);
  await assert.rejects(getActivationReadiness(fetcher,tenant,company),error=>error instanceof ActivationReadinessError&&error.status===status&&error.code===code);
 }
 const {fetcher,calls}=mock({readiness:sample});
 await assert.rejects(getActivationReadiness(fetcher,'invalid',company),error=>error.status===404);
 assert.equal(calls.length,0);
});

test('autorização explícita de ativação usa MFA via cookie e chave idempotente, nunca a key do Gemini',async()=>{
 const key=randomUUID(),approvalToken=randomUUID(),viewerId=randomUUID();
 const {fetcher,calls}=mock({tenantId:tenant,companyId:company,status:'active',auditRecorded:true,replayed:false});
 const result=await approveActivation(fetcher,tenant,company,viewerId,approvalToken,key,'ATIVAR EMPRESA');
 assert.equal(result.status,'active');
 assert.equal(calls.length,1);
 assert.equal(calls[0].options.method,'POST');
 assert.equal(calls[0].options.credentials,'include');
 assert.equal(calls[0].options.headers['idempotency-key'],key);
 assert.equal(calls[0].options.headers['x-planora-actor'],viewerId);
 assert.deepEqual(JSON.parse(calls[0].options.body),{approvalToken,confirmation:'ATIVAR EMPRESA'});
 assert.equal(calls[0].options.body.includes('GEMINI_API_KEY'),false);
});
test('confirmação inválida, replay falso e contrato de resposta alterado são rejeitados',async()=>{
 const key=randomUUID(),approvalToken=randomUUID(),id=randomUUID();
 const {fetcher,calls}=mock({tenantId:tenant,companyId:company,status:'active',auditRecorded:true,replayed:false});
 await assert.rejects(approveActivation(fetcher,tenant,company,id,approvalToken,key,'sim'),e=>e.code==='INVALID_CONFIRMATION');
 await assert.rejects(approveActivation(fetcher,tenant,company,id,approvalToken,'invalid','ATIVAR EMPRESA'),e=>e.code==='INVALID_CONFIRMATION');
 assert.equal(calls.length,0);
 for(const body of [
  {tenantId:tenant,companyId:company,status:'active',auditRecorded:false,replayed:false},
  {tenantId:tenant,companyId:randomUUID(),status:'active',auditRecorded:true,replayed:false},
  {tenantId:tenant,companyId:company,status:'pending',auditRecorded:true,replayed:false},
  {tenantId:tenant,companyId:company,status:'active',auditRecorded:true,replayed:'no'}
 ]){
  const bad=mock(body);
  await assert.rejects(approveActivation(bad.fetcher,tenant,company,id,approvalToken,key,'ATIVAR EMPRESA'),
    e=>e.code==='INVALID_RESPONSE');
 }
 const gone=mock({code:'PREFLIGHT_REQUIRED'},409);
 await assert.rejects(approveActivation(gone.fetcher,tenant,company,id,approvalToken,key,'ATIVAR EMPRESA'),
   e=>e.status===409&&e.code==='PREFLIGHT_REQUIRED');
});
