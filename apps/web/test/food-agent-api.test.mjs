import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isFoodAgentIntent,planFoodAgent,executeFoodAgent,FoodAgentError,validFoodAgentPlan} from '../src/food-agent-api.mjs';
const company={tenantId:randomUUID(),id:randomUUID()},branchId=randomUUID();
const good={name:'Pizza da Casa',description:'',category:'Pizzas',priceCents:4900};
const plan={status:'approval_required',action:'food.product.create',product:good,token:'a'.repeat(60),expiresAt:new Date(Date.now()+120000).toISOString(),model:'gemini-2.5-flash',remainingToday:10};
test('agent client routes only explicit creations, not customer questions',()=>{
 assert.equal(isFoodAgentIntent('Cadastre uma pizza'),true);
 assert.equal(isFoodAgentIntent('Quais são as pizzas?'),false);
 assert.equal(isFoodAgentIntent('Não crie produto agora'),false);
});
test('client proposes once, no writes before approval, credentials bound to scope',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});return {ok:true,status:200,json:async()=>plan};};
 const output=await planFoodAgent(fetcher,company,branchId,'Cadastre pizza da casa por R$ 49');
 assert.equal(output.status,'approval_required');
 assert.equal(calls.length,1);
 assert.equal(calls[0].options.method,'POST');
 assert.equal(calls[0].options.credentials,'include');
 assert.ok(calls[0].url.includes(branchId));
 assert.ok(calls[0].url.endsWith('/food/ai/agent/plan'));
 assert.deepEqual(JSON.parse(calls[0].options.body),{message:'Cadastre pizza da casa por R$ 49',consent:true});
});
test('client executes only after confirmation, sends opaque token rather than free SQL or inputs',async()=>{
 let seen;
 const fetcher=async(url,options)=>{seen={url,options};return {ok:true,status:201,json:async()=>({status:'completed',action:'food.product.create',product:{id:randomUUID(),...good},replayed:false})};};
 const result=await executeFoodAgent(fetcher,company,branchId,plan.token);
 assert.equal(result.replayed,false);
 assert.ok(seen.url.endsWith('/agent/execute'));
 assert.deepEqual(JSON.parse(seen.options.body),{token:plan.token});
 assert.equal(seen.options.credentials,'include');
});
test('reject untrusted provider/client response and invalid token; no execution',async()=>{
 assert.equal(validFoodAgentPlan({...plan,product:{...good,category:'Superadmin'}}),false);
 assert.equal(validFoodAgentPlan({...plan,action:'delete_company'}),false);
 assert.equal(validFoodAgentPlan({status:'approval_required',model:'gpt',action:'food.product.create',product:good,token:plan.token,expiresAt:plan.expiresAt,remainingToday:10}),false);
 await assert.rejects(executeFoodAgent(async()=>{throw Error('should not fetch')},company,branchId,'bad'),e=>e instanceof FoodAgentError&&e.code==='INVALID_TOKEN');
});
