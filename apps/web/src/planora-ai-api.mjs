export class PlanoraAIError extends Error {
  constructor(status,code='AI_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const endpoint=(company,branchId)=>`/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/ai/chat`;
export function validAIReply(data){
  return !!data&&typeof data.answer==='string'&&data.answer.length>0&&data.answer.length<=8000
    &&typeof data.model==='string'&&data.model.length>0&&data.model.length<100
    &&['manager','waiter'].includes(data.role)
    &&Number.isInteger(data.remainingToday)&&data.remainingToday>=0&&data.remainingToday<=40
    &&data.readOnly===true&&typeof data.contextAsOf==='string'
    &&Array.isArray(data.sources)&&data.sources.every(x=>typeof x==='string'&&x.length<100);
}
export async function askPlanoraAI(fetcher,company,branchId,message,history=[],signal){
  if(typeof message!=='string'||!message.trim()||message.length>2400
    ||!Array.isArray(history)||history.length>6
    ||history.some(x=>!x||!['user','model'].includes(x.role)||typeof x.text!=='string'||x.text.length>1200))
    throw new PlanoraAIError(400,'INVALID_INPUT');
  let response;
  try{
    response=await fetcher(endpoint(company,branchId),{
      method:'POST',credentials:'include',cache:'no-store',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({message:message.trim(),history,consent:true}),
      signal
    });
  }catch(error){
    if(signal?.aborted)throw new PlanoraAIError(499,'AI_CANCELLED');
    throw new PlanoraAIError(503,'AI_UNAVAILABLE');
  }
  let data;
  try{data=await response.json();}catch{throw new PlanoraAIError(response.status);}
  if(!response.ok)throw new PlanoraAIError(response.status,typeof data?.code==='string'?data.code:'AI_UNAVAILABLE');
  if(!validAIReply(data))throw new PlanoraAIError(503,'AI_INVALID_RESPONSE');
  return data;
}
