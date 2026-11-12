export class PlatformOperationsError extends Error {
  constructor(status,code='UNAVAILABLE'){super('Não foi possível consultar o Centro de Operações.');this.status=status;this.code=code;}
}

const states=new Set(['queued','running','retry_wait','blocked','failed','completed']);
const steps=new Set(['validate','owner','plan','activate']);
const stepStates=new Set(['waiting','completed','failed']);
const validNumber=value=>Number.isSafeInteger(value)&&value>=0;
const validTime=value=>typeof value==='string'&&!Number.isNaN(Date.parse(value));
const validEvent=value=>value&&typeof value==='object'
  && typeof value.id==='string'&&typeof value.tenantId==='string'&&typeof value.companyId==='string'
  && typeof value.companyName==='string'&&['queued','claimed','retry_scheduled','blocked','failed','retry_requested'].includes(value.event)
  && validTime(value.occurredAt);
const validJob=value=>value&&typeof value==='object'
  && typeof value.tenantId==='string'&&typeof value.companyId==='string'&&typeof value.companyName==='string'
  && value.companyName.length>0&&typeof value.tenantStatus==='string'&&states.has(value.state)
  && (value.blockedReason===null||typeof value.blockedReason==='string')
  && (value.lastErrorCode===null||typeof value.lastErrorCode==='string')
  && validNumber(value.attempts)&&validTime(value.nextAttemptAt)&&validTime(value.updatedAt)
  && Array.isArray(value.steps)&&value.steps.length<=4
  && value.steps.every(s=>s&&steps.has(s.step)&&stepStates.has(s.state));
export function validOperations(value){
  if(!value||typeof value!=='object'||!validTime(value.serverTime)||!value.summary||typeof value.summary!=='object'
    ||!Array.isArray(value.jobs)||value.jobs.length>100||!value.jobs.every(validJob)
    ||!Array.isArray(value.events)||value.events.length>30||!value.events.every(validEvent))return false;
  return ['companies','activeCompanies','pendingCompanies','jobs','queued','running','retryWait','blocked','failed','completed']
    .every(key=>validNumber(value.summary[key])) &&
    value.summary.queued+value.summary.running+value.summary.retryWait+value.summary.blocked
      +value.summary.failed+value.summary.completed===value.summary.jobs;
}
export async function getPlatformOperations(fetcher,signal,limit=50){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new PlatformOperationsError(400,'INVALID_QUERY');
  const response=await fetcher(`/api/platform/operations?limit=${limit}`,{credentials:'include',cache:'no-store',signal});
  let data;
  try{data=await response.json();}catch{throw new PlatformOperationsError(response.status);}
  if(!response.ok)throw new PlatformOperationsError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  if(!validOperations(data))throw new PlatformOperationsError(503,'INVALID_RESPONSE');
  return data;
}
const csvCell=value=>{
  const clean=String(value??'').replace(/[\r\n\t]+/g,' ').trim();
  const safe=/^[=+@-]/.test(clean)?"'"+clean:clean;
  return '"'+safe.replaceAll('"','""')+'"';
};
export function exportOperationsCsv(rows){
  const head=['Empresa','Tenant ID','Empresa ID','Situação','Preparação','Tentativas','Bloqueio','Erro','Atualizado em'];
  const out=rows.map(row=>[row.companyName,row.tenantId,row.companyId,row.tenantStatus,row.state,
    row.attempts,row.blockedReason,row.lastErrorCode,row.updatedAt].map(csvCell).join(';'));
  return '\ufeff'+[head.map(csvCell).join(';'),...out].join('\r\n')+'\r\n';
}
