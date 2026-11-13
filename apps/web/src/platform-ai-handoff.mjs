// Planos operacionais locais: o texto do Gemini NUNCA escolhe destino,
// parâmetros ou URL. O operador seleciona uma empresa do backend autenticado.
export const actionTypes=Object.freeze({
  'platform.company.activate':{
    label:'Ativar empresa',permission:'platform.companies.activate',
    operation:'Exige pré-requisitos conferidos, MFA recente e confirmação literal no Superadmin.'
  },
  'platform.provision.retry':{
    label:'Revisar falha de provisionamento',permission:'platform.companies.edit',
    operation:'Revisão no fluxo de provisionamento, sem chamar o worker por esta tela.'
  }
});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const acceptedStates=new Set(['queued','blocked','failed','retry_wait','running','completed']);
export function buildPlatformHandoff(action,job,readiness){
  if(!Object.hasOwn(actionTypes,action)||!job||typeof job!=='object'
    ||typeof job.tenantId!=='string'||typeof job.companyId!=='string'
    ||!uuid.test(job.tenantId)||!uuid.test(job.companyId)
    ||typeof job.companyName!=='string'||!job.companyName.trim()||job.companyName.length>200
    ||!acceptedStates.has(job.state)||typeof job.tenantStatus!=='string'
    ||job.tenantStatus.length>40)throw new Error('INVALID_ACTION_TARGET');
  const activation=action==='platform.company.activate';
  if(activation&&(!readiness||typeof readiness!=='object'
    ||readiness.readOnly!==true||typeof readiness.readyForManualApproval!=='boolean'
    ||!Array.isArray(readiness.blockers)
    ||readiness.blockers.some(x=>typeof x!=='string')))throw new Error('INVALID_READINESS');
  const blockers=[];
  if(job.tenantStatus!=='pending')blockers.push('Empresa não está pendente.');
  if(activation){
    if(!readiness.readyForManualApproval){
      blockers.push('Pré-requisitos da ativação ainda não atendidos.');
      blockers.push(...readiness.blockers.map(x=>({TENANT_NOT_PENDING:'Status do espaço',PROFILE_INCOMPLETE:'Cadastro',
        PROVISION_JOB_NOT_READY:'Fila de provisionamento',VALIDATION_NOT_COMPLETED:'Validação inicial',
        OWNER_NOT_ACCEPTED:'Aceite do responsável',ELIGIBLE_CONTRACT_REQUIRED:'Contrato comercial'}[x]??'Requisito não atendido')));
    }
  }else if(job.state!=='failed')blockers.push('Apenas jobs em falha podem ser reenviados para revisão.');
  const url=`/app/empresas/${encodeURIComponent(job.tenantId)}/${encodeURIComponent(job.companyId)}`;
  return Object.freeze({
    version:1,capability:action,title:actionTypes[action].label,companyName:job.companyName,
    tenantId:job.tenantId,companyId:job.companyId,
    readOnly:true,executed:false,requiresHumanApproval:true,authoritativeSource:'platform_operations',
    status:blockers.length?'blocked':'reviewable',blockers,
    steps:activation?['Revisar perfil, responsável e contrato publicado','Confirmar situação atual do provisionamento',
      'Abrir a empresa no Superadmin e realizar MFA recente','Autorizar a operação na tela nativa e revisar auditoria']
      :['Conferir motivo e tentativas do job','Abrir a empresa no Superadmin','Solicitar nova tentativa manual, se autorizada'],
    destination:url
  });
}
