export class PlatformAIError extends Error {
  constructor(status,code='AI_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
export function validPlatformAIResponse(data){
  return !!data&&typeof data.answer==='string'&&data.answer.length>0&&data.answer.length<=8000
    &&typeof data.model==='string'&&data.model.startsWith('gemini-')
    &&data.role==='platform'&&data.readOnly===true
    &&Number.isInteger(data.remainingToday)&&data.remainingToday>=0&&data.remainingToday<=40
    &&typeof data.contextAsOf==='string'
    &&Array.isArray(data.sources)&&data.sources.every(x=>typeof x==='string'&&x.length<=100);
}
export async function askPlatformAI(fetcher,message,history=[],signal){
  if(typeof message!=='string'||!message.trim()||message.length>2400
    ||!Array.isArray(history)||history.length>6
    ||history.some(item=>!item||!['user','model'].includes(item.role)
      ||typeof item.text!=='string'||item.text.length>1200))
    throw new PlatformAIError(400,'INVALID_INPUT');
  let response;
  try{
    response=await fetcher('/api/platform/ai/chat',{
      method:'POST',credentials:'include',cache:'no-store',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({message:message.trim(),history,consent:true}),signal
    });
  }catch{
    if(signal?.aborted)throw new PlatformAIError(499,'AI_CANCELLED');
    throw new PlatformAIError(503,'AI_UNAVAILABLE');
  }
  let data;
  try{data=await response.json();}catch{throw new PlatformAIError(response.status);}
  if(!response.ok)throw new PlatformAIError(response.status,typeof data?.code==='string'?data.code:'AI_UNAVAILABLE');
  if(!validPlatformAIResponse(data))throw new PlatformAIError(503,'AI_INVALID_RESPONSE');
  return data;
}
