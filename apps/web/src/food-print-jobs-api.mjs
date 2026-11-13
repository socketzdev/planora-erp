export class FoodPrintError extends Error {
  constructor(status, code='UNAVAILABLE') {
    super('Não foi possível consultar as comandas pendentes.');
    this.status=status;
    this.code=code;
  }
}
const endpoint=(company,branchId)=>`/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/print-jobs`;
const isString=value=>typeof value==='string'&&value.length>0;
export const validPrintJob=job=>!!job&&typeof job==='object'
  && isString(job.id)&&isString(job.sessionId)&&isString(job.tableId)
  && isString(job.createdAt)&&isString(job.createdBy)
  && (job.dispatchStatus==null||['claimed','sent_to_socket','unknown'].includes(job.dispatchStatus))
  && (job.dispatchAttemptId==null||isString(job.dispatchAttemptId))
  && (job.dispatchedAt==null||isString(job.dispatchedAt))
  && (job.retryCount==null||(Number.isInteger(job.retryCount)&&job.retryCount>=0&&job.retryCount<=20))
  && job.payload&&typeof job.payload==='object'
  && job.payload.sessionId===job.sessionId&&job.payload.tableId===job.tableId
  && isString(job.payload.tableName)&&typeof job.payload.tableArea==='string'
  && isString(job.payload.openedBy)
  && Array.isArray(job.payload.items)&&job.payload.items.length>0
  && job.payload.items.every(item=>item&&isString(item.id)&&isString(item.name)
    && Number.isSafeInteger(item.quantity)&&item.quantity>0&&item.quantity<=99
    && typeof item.notes==='string'&&item.notes.length<=200);

async function parse(response) {
  let data;
  try{data=await response.json();}catch{throw new FoodPrintError(response.status);}
  if(!response.ok)throw new FoodPrintError(response.status,typeof data?.code==='string'?data.code:'UNAVAILABLE');
  return data;
}
export async function getFoodPrintJobs(fetcher,company,branchId,signal) {
  const data=await parse(await fetcher(endpoint(company,branchId),{
    credentials:'include',cache:'no-store',signal
  }));
  if(!data||!Array.isArray(data.jobs)||data.jobs.length>100
    ||!Number.isSafeInteger(data.pendingCount)||data.pendingCount<0
    ||data.pendingCount<data.jobs.length||!data.jobs.every(validPrintJob))
    throw new FoodPrintError(503,'INVALID_RESPONSE');
  return {jobs:data.jobs,pendingCount:data.pendingCount};
}
export async function confirmFoodPrintJob(fetcher,company,branchId,jobId) {
  if(!isString(jobId))throw new FoodPrintError(400,'INVALID_PRINT_JOB');
  const data=await parse(await fetcher(`${endpoint(company,branchId)}/${encodeURIComponent(jobId)}/confirm`,{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json'},body:'{}'
  }));
  if(!data||data.state!=='confirmed'||typeof data.replayed!=='boolean')
    throw new FoodPrintError(503,'INVALID_RESPONSE');
  return data;
}
