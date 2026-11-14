import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isFoodAgentIntent,validFoodAgentPlan,executeFoodAgent,fetchFoodAgentAudit} from '../src/food-agent-api.mjs';
const company={tenantId:randomUUID(),id:randomUUID()},branchId=randomUUID();
const common={status:'approval_required',token:'a'.repeat(65),expiresAt:new Date(Date.now()+120000).toISOString(),model:'gemini-2.5-flash',remainingToday:10};
test('client recognizes table and stock creation but not reporting or negatives',()=>{
 for(const text of ['Crie mesa 12','Cadastre insumo farinha no estoque','Cadastrar pizza por R$ 40'])
  assert.equal(isFoodAgentIntent(text),true,text);
 for(const text of ['Não crie mesas','Qual o estoque mínimo?','Ajustar estoque','Pagar a conta'])
  assert.equal(isFoodAgentIntent(text),false,text);
});
test('client validates new operation proposals and denies malformed data',()=>{
 assert.equal(validFoodAgentPlan({...common,action:'food.table.create',data:{name:'Mesa 12',area:'Salão',capacity:4}}),true);
 assert.equal(validFoodAgentPlan({...common,action:'food.stock.create',data:{name:'Farinha',unit:'kg',quantity:5,minQuantity:2}}),true);
 assert.equal(validFoodAgentPlan({...common,action:'food.stock.create',data:{name:'Farinha',unit:'kg',quantity:-1,minQuantity:2}}),false);
 assert.equal(validFoodAgentPlan({...common,action:'food.table.create',data:{name:'Mesa',area:'',capacity:4}}),false);
});
test('client accepts idempotent table and stock responses only with valid resource IDs',async()=>{
 for(const [action,field,data] of [
  ['food.table.create','table',{id:randomUUID(),name:'Mesa 12',area:'Salão',capacity:4,status:'free'}],
  ['food.stock.create','item',{id:randomUUID(),name:'Farinha',unit:'kg',quantity:5,minQuantity:2}]
 ]){
  const reply={status:'completed',action,[field]:data,replayed:false};
  const res=await executeFoodAgent(async()=>({ok:true,status:201,json:async()=>reply}),company,branchId,common.token);
  assert.equal(res.action,action);
 }
});
test('server audit endpoint is read-only, scoped and response-validated',async()=>{
 const event={key:randomUUID(),action:'food.stock.create',event:'completed',resourceId:randomUUID(),occurredAt:new Date().toISOString(),own:true};
 let options;
 const fetcher=async(_url,opts)=>{options=opts;return {ok:true,status:200,json:async()=>({events:[event]})};};
 const out=await fetchFoodAgentAudit(fetcher,company,branchId);
 assert.equal(out.length,1);
 assert.equal(options.method,'GET');
 assert.equal(options.credentials,'include');
 await assert.rejects(fetchFoodAgentAudit(async()=>({ok:true,status:200,json:async()=>({events:[{...event,action:'admin.delete'}]})}),company,branchId),e=>e.code==='AGENT_INVALID_RESPONSE');
});
