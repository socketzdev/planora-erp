import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {operationIntent,validAgentOperation,signAgentOperation,verifyAgentOperation,explicitNumbersMatch} from '../dist/ai/agent-operations.js';
import {planAgentOperationWithGemini} from '../dist/ai/agent-operation-gemini.js';
const scope={tenantId:randomUUID(),companyId:randomUUID(),branchId:randomUUID()};
const identity={userId:randomUUID(),sessionId:randomUUID(),platform:null};
const key='test-secret-for-agent-audit-over-thirty-two-chars';
const table={name:'Mesa 12',area:'Salão',capacity:4};
const stock={name:'Farinha',unit:'kg',quantity:5,minQuantity:2};
const ok=(parts)=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts}}],usageMetadata:{promptTokenCount:11,candidatesTokenCount:9,totalTokenCount:20}}),{status:200});
test('agent selects only closed, positive create intents',()=>{
 assert.equal(operationIntent('Crie a mesa 12 na área Salão com 4 lugares'),'food.table.create');
 assert.equal(operationIntent('Cadastre insumo farinha no estoque: 5 kg, mínimo 2 kg'),'food.stock.create');
 for(const request of ['Não crie uma mesa','Quais mesas estão livres?','Ajuste estoque','Crie mesa e item de estoque','Apague mesa'])
  assert.equal(operationIntent(request),null,request);
});
test('table and stock tools reject missing fields, unknown keys, invalid quantities',()=>{
 assert.deepEqual(validAgentOperation('food.table.create',table),table);
 assert.deepEqual(validAgentOperation('food.stock.create',stock),stock);
 for(const invalid of [{...table,capacity:31},{...table,area:''},{...table,capacity:2.5},{...table,action:'delete'}])
  assert.equal(validAgentOperation('food.table.create',invalid),null);
 for(const invalid of [{...stock,quantity:-1},{...stock,quantity:1.2345},{...stock,minQuantity:1000001},
  {...stock,unit:'usd'},{...stock,quantity:'5'},{...stock,payment:'cash'}])
  assert.equal(validAgentOperation('food.stock.create',invalid),null);
});
test('signed operation is session and branch scoped, expiry bound and tamper resistant',()=>{
 const now=1800000000000;
 const signed=signAgentOperation(scope,identity,'food.table.create',table,key,now);
 assert.equal(verifyAgentOperation(signed.token,scope,identity,key,now)?.data.name,table.name);
 assert.equal(verifyAgentOperation(signed.token,scope,identity,key,now+179999)?.key,signed.proposal.key);
 assert.equal(verifyAgentOperation(signed.token,scope,identity,key,now+180000),null);
 assert.equal(verifyAgentOperation(signed.token,{...scope,branchId:randomUUID()},identity,key,now),null);
 assert.equal(verifyAgentOperation(signed.token,scope,{...identity,sessionId:randomUUID()},key,now),null);
 assert.equal(verifyAgentOperation(signed.token,scope,{...identity,userId:randomUUID()},key,now),null);
 assert.equal(verifyAgentOperation(signed.token,scope,identity,key+'x',now),null);
 assert.equal(verifyAgentOperation(signed.token.slice(0,-1)+(signed.token.endsWith('A')?'B':'A'),scope,identity,key,now),null);
 assert.ok(!Buffer.from(signed.token.split('.')[0],'base64url').toString('utf8').includes(identity.sessionId));
});
test('model quantities and explicit request must agree',()=>{
 assert.equal(explicitNumbersMatch('food.table.create','Crie mesa 12 no salão com 4 lugares',table),true);
 assert.equal(explicitNumbersMatch('food.table.create','Crie mesa 12 com 3 lugares',table),false);
 assert.equal(explicitNumbersMatch('food.stock.create','Cadastre insumo farinha com 5 kg e mínimo 2 kg',stock),true);
 assert.equal(explicitNumbersMatch('food.stock.create','Cadastre farinha no estoque sem quantidade',stock),false);
});
test('Gemini tools are constrained to a single named draft and require explicit fields',async()=>{
 const apiKey='dummy-key-not-production';
 const fetcher=async(url,options)=>{
  assert.ok(url.includes('gemini-2.5-flash'));
  const request=JSON.parse(options.body);
  assert.equal(request.store,false);
  assert.equal(request.tools[0].functionDeclarations[0].name,'draft_food_table');
  assert.equal(request.toolConfig.functionCallingConfig.mode,'AUTO');
  return ok([{functionCall:{name:'draft_food_table',args:table}}]);
 };
 const result=await planAgentOperationWithGemini('Crie mesa 12 no salão com 4 lugares','food.table.create',{apiKey,fetcher});
 assert.deepEqual(result.data,table);
 const denied=await planAgentOperationWithGemini('Crie uma mesa','food.table.create',{apiKey,fetcher:async()=>ok([{functionCall:{name:'draft_food_stock',args:stock}}])}).catch(e=>e);
 assert.equal(denied.code,'AI_INVALID_RESPONSE');
 const missing=await planAgentOperationWithGemini('Crie mesa','food.table.create',{apiKey,fetcher:async()=>ok([{text:'Qual área?'}])});
 assert.equal(missing.data,null);
 assert.match(missing.clarification,/área/);
});
