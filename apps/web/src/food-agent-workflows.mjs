export class AgentWorkflowError extends Error{
 constructor(status,code='WORKFLOW_UNAVAILABLE'){super(code);this.status=status;this.code=code;}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const WORKFLOW_KINDS=Object.freeze(['low_stock','table_attention']);
export const WORKFLOW_INTERVALS=Object.freeze([15,60,240,1440]);
const endpoint=(company,branch)=>'/api/tenant-contexts/'+encodeURIComponent(company.tenantId)
 +'/companies/'+encodeURIComponent(company.id)+'/branches/'+encodeURIComponent(branch)+'/food/ai/workflows';
const iso=value=>value===null||(typeof value==='string'&&Number.isFinite(Date.parse(value)));
const isWorkflow=work=>work&&typeof work==='object'&&uuid.test(work.id)
 &&WORKFLOW_KINDS.includes(work.kind)&&WORKFLOW_INTERVALS.includes(work.intervalMinutes)
 &&typeof work.enabled==='boolean'&&iso(work.nextRunAt)&&iso(work.lastRunAt)
 &&(work.enabled?work.nextRunAt!==null:work.nextRunAt===null);
const isRun=run=>run&&uuid.test(run.id)&&WORKFLOW_KINDS.includes(run.kind)
 &&Number.isSafeInteger(run.count)&&run.count>=0&&run.count<=1000000
 &&typeof run.evaluatedAt==='string'&&Number.isFinite(Date.parse(run.evaluatedAt));
async function parse(response){
 let value;try{value=await response.json();}catch{throw new AgentWorkflowError(response.status,'WORKFLOW_INVALID_RESPONSE');}
 if(!response.ok)throw new AgentWorkflowError(response.status,value?.code??'WORKFLOW_UNAVAILABLE');
 return value;
}
export function validWorkflowState(value){
 return !!value&&Array.isArray(value.workflows)&&value.workflows.length<=2
  &&value.workflows.every(isWorkflow)&&new Set(value.workflows.map(w=>w.kind)).size===value.workflows.length
  &&Array.isArray(value.runs)&&value.runs.length<=20&&value.runs.every(isRun);
}
export async function getAgentWorkflows(fetcher,company,branch,signal){
 if(!uuid.test(branch))throw new AgentWorkflowError(400,'INVALID_SCOPE');
 const result=await parse(await fetcher(endpoint(company,branch),{method:'GET',credentials:'include',cache:'no-store',signal}));
 if(!validWorkflowState(result))throw new AgentWorkflowError(503,'WORKFLOW_INVALID_RESPONSE');
 return result;
}
export async function saveAgentWorkflow(fetcher,company,branch,config,signal){
 if(!uuid.test(branch)||!config||!WORKFLOW_KINDS.includes(config.kind)
  ||!WORKFLOW_INTERVALS.includes(config.intervalMinutes)||typeof config.enabled!=='boolean')
  throw new AgentWorkflowError(400,'INVALID_WORKFLOW');
 const result=await parse(await fetcher(endpoint(company,branch),{
  method:'POST',credentials:'include',cache:'no-store',
  headers:{'content-type':'application/json'},
  body:JSON.stringify({kind:config.kind,intervalMinutes:config.intervalMinutes,enabled:config.enabled}),signal
 }));
 if(!isWorkflow(result?.workflow)||result.workflow.kind!==config.kind||result.workflow.enabled!==config.enabled)
  throw new AgentWorkflowError(503,'WORKFLOW_INVALID_RESPONSE');
 return result.workflow;
}
