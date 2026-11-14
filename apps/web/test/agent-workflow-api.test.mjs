import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {getAgentWorkflows,saveAgentWorkflow,validWorkflowState,AgentWorkflowError} from '../src/food-agent-workflows.mjs';
const company={tenantId:randomUUID(),id:randomUUID()},branchId=randomUUID();
const mk=(kind='low_stock',enabled=true)=>({
 id:randomUUID(),kind,enabled,intervalMinutes:60,lastRunAt:null,
 nextRunAt:enabled?new Date(Date.now()+3600000).toISOString():null
});
test('workflow client rejects invalid shapes and unbounded responses',()=>{
 const valid={workflows:[mk()],runs:[{id:randomUUID(),kind:'low_stock',count:0,evaluatedAt:new Date().toISOString()}]};
 assert.equal(validWorkflowState(valid),true);
 assert.equal(validWorkflowState({...valid,workflows:[mk(),mk()]}),false,'duplicates');
 assert.equal(validWorkflowState({...valid,workflows:[{...mk(),intervalMinutes:999}]}),false);
 assert.equal(validWorkflowState({...valid,runs:[{...valid.runs[0],count:-1}]}),false);
 assert.equal(validWorkflowState({...valid,runs:new Array(21).fill(valid.runs[0])}),false);
});
test('workflow client uses scoped GET and no-store, checks response',async()=>{
 const seen=[];
 const fetcher=async(url,options)=>{seen.push({url,options});return {
  ok:true,status:200,json:async()=>({workflows:[],runs:[]})
 };};
 assert.deepEqual(await getAgentWorkflows(fetcher,company,branchId),{workflows:[],runs:[]});
 assert.equal(seen[0].options.method,'GET');
 assert.equal(seen[0].options.credentials,'include');
 assert.equal(seen[0].options.cache,'no-store');
 assert.ok(seen[0].url.includes(branchId));
});
test('workflow client never enables silently; explicit POST body is closed',async()=>{
 let seen;
 const fetcher=async(url,options)=>{seen={url,options};return {ok:true,status:200,json:async()=>({
  workflow:mk('table_attention',false)
 })};};
 const output=await saveAgentWorkflow(fetcher,company,branchId,{kind:'table_attention',intervalMinutes:60,enabled:false});
 assert.equal(output.enabled,false);
 assert.equal(seen.options.method,'POST');
 assert.deepEqual(JSON.parse(seen.options.body),{kind:'table_attention',intervalMinutes:60,enabled:false});
 assert.equal(seen.options.credentials,'include');
 await assert.rejects(
  saveAgentWorkflow(async()=>{throw Error('must not fetch')},company,branchId,{kind:'external_send',intervalMinutes:1,enabled:true}),
  e=>e instanceof AgentWorkflowError&&e.code==='INVALID_WORKFLOW');
});
test('workflow client fails closed on unsupported server data',async()=>{
 await assert.rejects(getAgentWorkflows(async()=>({ok:true,status:200,json:async()=>({
  workflows:[{...mk(),kind:'payment.execute'}],runs:[]})}),company,branchId),e=>e.code==='WORKFLOW_INVALID_RESPONSE');
});
