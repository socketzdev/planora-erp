import {validAITokenUsage} from './ai-token-usage.mjs';
export class PlanoraAIError extends Error {
  constructor(status,code='AI_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const endpoint=(company,branchId)=>`/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/ai/chat`;
const allowedFoodSkills=new Set(['food.tables.summary','food.menu.sample','food.finance.today','food.stock.low']);
export function validAIPlan(plan,role){
  return !!plan&&plan.version===1&&plan.domain==='food'&&plan.readOnly===true
    &&typeof plan.actionRequested==='boolean'&&plan.selection==='server-rule-v1'
    &&Array.isArray(plan.capabilities)&&plan.capabilities.length>=1&&plan.capabilities.length<=4
    &&new Set(plan.capabilities.map(c=>c.id)).size===plan.capabilities.length
    &&plan.capabilities.every(c=>c&&allowedFoodSkills.has(c.id)
      &&typeof c.label==='string'&&c.label.length>0&&c.label.length<=100
      &&(role==='manager'||(c.id!=='food.finance.today'&&c.id!=='food.stock.low')));
}
export function validAIReply(data){
  return !!data&&typeof data.answer==='string'&&data.answer.length>0&&data.answer.length<=8000
    &&typeof data.model==='string'&&data.model.length>0&&data.model.length<100
    &&['manager','waiter'].includes(data.role)
    &&Number.isInteger(data.remainingToday)&&data.remainingToday>=0&&data.remainingToday<=40
    &&data.readOnly===true&&typeof data.contextAsOf==='string'
    &&Array.isArray(data.sources)&&data.sources.every(x=>typeof x==='string'&&x.length<100)
    &&validAIPlan(data.plan,data.role)&&data.sources.length===data.plan.capabilities.length
    &&data.sources.every((x,i)=>x===data.plan.capabilities[i].label)
    &&Array.isArray(data.evidence)&&data.evidence.length===data.plan.capabilities.length
    &&data.evidence.every(x=>typeof x==='string'&&x.length<=200)
    &&validAITokenUsage(data.tokenUsage);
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
  }catch{
    if(signal?.aborted)throw new PlanoraAIError(499,'AI_CANCELLED');
    throw new PlanoraAIError(503,'AI_UNAVAILABLE');
  }
  let data;
  try{data=await response.json();}catch{throw new PlanoraAIError(response.status);}
  if(!response.ok)throw new PlanoraAIError(response.status,typeof data?.code==='string'?data.code:'AI_UNAVAILABLE');
  if(!validAIReply(data))throw new PlanoraAIError(503,'AI_INVALID_RESPONSE');
  return data;
}
