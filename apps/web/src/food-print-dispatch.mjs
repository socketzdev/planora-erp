// Despacho protegido por reserva transacional no PostgreSQL.
export class FoodDispatchError extends Error{
  constructor(code,status=0){super('Não foi possível confirmar o despacho térmico.');this.code=code;this.status=status;}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const endpoint=(company,branchId,jobId)=>
  '/api/tenant-contexts/'+encodeURIComponent(company.tenantId)+'/companies/'+encodeURIComponent(company.id)+
  '/branches/'+encodeURIComponent(branchId)+'/food/print-jobs/'+encodeURIComponent(jobId);
async function post(fetcher,url,body){
  let response;
  try{response=await fetcher(url,{method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json'},body:JSON.stringify(body)});}
  catch{throw new FoodDispatchError('BACKEND_UNAVAILABLE');}
  let data;
  try{data=await response.json();}catch{throw new FoodDispatchError('INVALID_RESPONSE',response.status);}
  if(!response.ok)throw new FoodDispatchError(typeof data?.code==='string'?data.code:'DISPATCH_FAILED',response.status);
  if(!data||!['claimed','sent_to_socket','unknown'].includes(data.state)||typeof data.replayed!=='boolean')
    throw new FoodDispatchError('INVALID_RESPONSE',response.status);
  return data;
}
export async function claimFoodPrint(fetcher,company,branchId,jobId,attemptId,terminalId,manualRetry=false,reason=''){
  if(![jobId,attemptId,terminalId].every(x=>typeof x==='string'&&uuid.test(x))
    ||typeof manualRetry!=='boolean'||typeof reason!=='string'||reason.length>120
    ||(manualRetry&&reason.trim().length<8))
    throw new FoodDispatchError('INVALID_DISPATCH',400);
  return post(fetcher,endpoint(company,branchId,jobId)+'/dispatch',
    {attemptId,terminalId,manualRetry,reason});
}
export async function reportFoodPrint(fetcher,company,branchId,jobId,attemptId,state){
  if(!uuid.test(jobId)||!uuid.test(attemptId)||!['sent_to_socket','unknown'].includes(state))
    throw new FoodDispatchError('INVALID_DISPATCH',400);
  return post(fetcher,endpoint(company,branchId,jobId)+'/report',{attemptId,state});
}
export async function dispatchThermalJob({fetcher,company,branchId,job,attemptId,terminalId,
 paperSize,key,port,manualRetry=false,reason='',printer}){
  const claimed=await claimFoodPrint(fetcher,company,branchId,job.id,attemptId,terminalId,manualRetry,reason);
  if(claimed.state!=='claimed')throw new FoodDispatchError('ALREADY_DISPATCHED',409);
  try{
    await printer(fetcher,job,paperSize,key,port,attemptId);
  }catch(error){
    // Erro de rede pode acontecer depois de impressão física: registrar UNKNOWN.
    try{await reportFoodPrint(fetcher,company,branchId,job.id,attemptId,'unknown');}
    catch{throw new FoodDispatchError('REPORT_FAILED');}
    throw error;
  }
  try{await reportFoodPrint(fetcher,company,branchId,job.id,attemptId,'sent_to_socket');}
  catch{throw new FoodDispatchError('REPORT_FAILED');}
  return {state:'sent_to_socket',physicalConfirmed:false};
}
