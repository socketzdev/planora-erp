import {validAITokenUsage} from './ai-token-usage.mjs';
export class PlatformAIError extends Error {
  constructor(status,code='AI_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const allowedPlatformSkills=new Set(['platform.companies.summary','platform.provision.jobs']);
export function validPlatformAIPlan(plan){
  return !!plan&&plan.version===1&&plan.domain==='platform'&&plan.readOnly===true
    &&typeof plan.actionRequested==='boolean'&&plan.selection==='server-rule-v1'
    &&Array.isArray(plan.capabilities)&&plan.capabilities.length>=1&&plan.capabilities.length<=2
    &&new Set(plan.capabilities.map(c=>c.id)).size===plan.capabilities.length
    &&plan.capabilities.every(c=>c&&allowedPlatformSkills.has(c.id)
      &&typeof c.label==='string'&&c.label.length>0&&c.label.length<=100);
}
export function validPlatformAIResponse(data){
  return !!data&&typeof data.answer==='string'&&data.answer.length>0&&data.answer.length<=8000
    &&typeof data.model==='string'&&data.model.startsWith('gemini-')
    &&data.role==='platform'&&data.readOnly===true
    &&Number.isInteger(data.remainingToday)&&data.remainingToday>=0&&data.remainingToday<=40
    &&typeof data.contextAsOf==='string'
    &&Array.isArray(data.sources)&&data.sources.every(x=>typeof x==='string'&&x.length<=100)
    &&validPlatformAIPlan(data.plan)&&data.sources.length===data.plan.capabilities.length
    &&data.sources.every((x,i)=>x===data.plan.capabilities[i].label)
    &&Array.isArray(data.evidence)&&data.evidence.length===data.plan.capabilities.length
    &&data.evidence.every(x=>typeof x==='string'&&x.length<=200)
    &&validAITokenUsage(data.tokenUsage);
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
