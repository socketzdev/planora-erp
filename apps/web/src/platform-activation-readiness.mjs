export class ActivationReadinessError extends Error {
  constructor(status,code='UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses=new Set(['pending','active','suspended']);
const contracts=new Set(['none','proposed','trial','manual','cancelled']);
export const blockerLabels={
 TENANT_NOT_PENDING:'O espaço precisa estar no estado pendente.',
 PROFILE_INCOMPLETE:'Complete e confira os dados de cadastro da empresa.',
 PROVISION_JOB_NOT_READY:'A preparação está ausente, em execução, falhou ou exige revisão.',
 VALIDATION_NOT_COMPLETED:'A conferência inicial do provisionamento ainda não foi concluída.',
 OWNER_NOT_ACCEPTED:'O responsável ainda não aceitou o vínculo e o acesso da empresa.',
 ELIGIBLE_CONTRACT_REQUIRED:'Vincule um plano publicado com contrato manual ou teste ainda válido.'
};
export function validActivationReadiness(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 if(typeof value.approvalToken!=='string'||!uuid.test(value.approvalToken)
    ||typeof value.readyForManualApproval!=='boolean'||value.requiresExplicitApproval!==true
    ||value.readOnly!==true||!statuses.has(value.tenantStatus)
    ||!contracts.has(value.commercialState)||value.financialProof!=='not_verified'
    ||typeof value.checkedAt!=='string'||!Number.isFinite(Date.parse(value.checkedAt)))return false;
 const checks=value.checks;
 if(!checks||typeof checks!=='object'||Array.isArray(checks)
    ||!['profile','workerValidated','ownerAccepted','eligibleContract','jobAwaitingApproval'].every(k=>typeof checks[k]==='boolean'))return false;
 if(!Array.isArray(value.blockers)||value.blockers.length>6
    ||value.blockers.some(x=>typeof x!=='string'||!Object.hasOwn(blockerLabels,x))
    ||new Set(value.blockers).size!==value.blockers.length)return false;
 return value.readyForManualApproval=== (value.blockers.length===0)
    &&(value.readyForManualApproval?checks.profile&&checks.workerValidated&&checks.ownerAccepted&&checks.eligibleContract&&checks.jobAwaitingApproval&&value.tenantStatus==='pending':true);
}
export async function getActivationReadiness(fetcher,tenantId,companyId,signal){
 if(!uuid.test(tenantId)||!uuid.test(companyId))throw new ActivationReadinessError(404,'NOT_FOUND');
 let response;
 try{response=await fetcher(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/activation-readiness`,{
   method:'GET',credentials:'include',cache:'no-store',signal
 });}catch{
   if(signal?.aborted)throw new ActivationReadinessError(499,'CANCELLED');
   throw new ActivationReadinessError(503,'UNAVAILABLE');
 }
 let body;
 try{body=await response.json();}catch{throw new ActivationReadinessError(response.status,'INVALID_RESPONSE');}
 if(!response.ok)throw new ActivationReadinessError(response.status,typeof body?.code==='string'?body.code:'UNAVAILABLE');
 if(!validActivationReadiness(body?.readiness))throw new ActivationReadinessError(503,'INVALID_RESPONSE');
 return body.readiness;
}

export async function approveActivation(fetcher,tenantId,companyId,viewerId,approvalToken,key,confirmation,signal){
 if(![tenantId,companyId,approvalToken,key].every(value=>typeof value==='string'&&uuid.test(value))
  ||typeof viewerId!=='string'||!viewerId||confirmation!=='ATIVAR EMPRESA')
   throw new ActivationReadinessError(400,'INVALID_CONFIRMATION');
 let response;
 try{
  response=await fetcher(`/api/platform/companies/${encodeURIComponent(tenantId)}/${encodeURIComponent(companyId)}/activate`,{
   method:'POST',credentials:'include',cache:'no-store',
   headers:{'content-type':'application/json','idempotency-key':key,'x-planora-actor':viewerId},
   body:JSON.stringify({approvalToken,confirmation}),signal
  });
 }catch{
  if(signal?.aborted)throw new ActivationReadinessError(499,'CANCELLED');
  throw new ActivationReadinessError(503,'WRITE_UNAVAILABLE');
 }
 let body;
 try{body=await response.json();}catch{throw new ActivationReadinessError(response.status,'INVALID_RESPONSE');}
 if(!response.ok)throw new ActivationReadinessError(response.status,typeof body?.code==='string'?body.code:'WRITE_UNAVAILABLE');
 if(!body||body.tenantId!==tenantId||body.companyId!==companyId
   ||body.status!=='active'||body.auditRecorded!==true||typeof body.replayed!=='boolean')
  throw new ActivationReadinessError(503,'INVALID_RESPONSE');
 return body;
}
