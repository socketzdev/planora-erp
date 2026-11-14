import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isFoodAgentIntent,planFoodAgent,executeFoodAgent,validFoodAgentPlan} from '../src/food-agent-api.mjs';
const company={tenantId:randomUUID(),id:randomUUID()},branch=randomUUID();
const proposal={status:'approval_required',action:'food.stock.create',
 resource:{name:'Farinha',unit:'kg',quantity:10,minQuantity:2},
 token:'x'.repeat(60),model:'gemini-2.5-flash',expiresAt:new Date(Date.now()+120000).toISOString(),remainingToday:4};
test('Food Agent client recognizes stock and table creation, not unrelated actions',()=>{
 assert.equal(isFoodAgentIntent('Cadastre insumo no estoque'),true);
 assert.equal(isFoodAgentIntent('Crie mesa no Salão'),true);
 assert.equal(isFoodAgentIntent('Pague a conta'),false);
 assert.equal(isFoodAgentIntent('Não cadastre mesa'),false);
});
test('resource approval preview requires validated typed resource',()=>{
 assert.equal(validFoodAgentPlan(proposal),true);
 assert.equal(validFoodAgentPlan({...proposal,resource:{...proposal.resource,unit:'SQL'}}),false);
 assert.equal(validFoodAgentPlan({...proposal,resource:{...proposal.resource,quantity:-1}}),false);
 const table={...proposal,action:'food.table.create',resource:{name:'Mesa 12',area:'Salão',capacity:4}};
 assert.equal(validFoodAgentPlan(table),true);
 assert.equal(validFoodAgentPlan({...table,resource:{...table.resource,capacity:31}}),false);
});
test('planning and execution transport only message and signed approval token',async()=>{
 const calls=[];
 const fetcher=async (url,request)=>{calls.push({url,request});return {status:200,ok:true,json:async()=>proposal};};
 const plan=await planFoodAgent(fetcher,company,branch,'Cadastre estoque Farinha 10 kg mínimo 2');
 assert.equal(plan.action,'food.stock.create');
 assert.ok(calls[0].url.includes(branch));
 assert.equal(calls[0].request.credentials,'include');
 assert.equal(calls[0].request.method,'POST');
 const resource={id:randomUUID(),...proposal.resource};
 const execution=await executeFoodAgent(async(url,request)=>{calls.push({url,request});
  return {status:201,ok:true,json:async()=>({status:'completed',action:proposal.action,resource,replayed:false})};
 },company,branch,proposal.token);
 assert.equal(execution.action,'food.stock.create');
 assert.equal(execution.resource.name,'Farinha');
 assert.deepEqual(JSON.parse(calls[1].request.body),{token:proposal.token});
});
