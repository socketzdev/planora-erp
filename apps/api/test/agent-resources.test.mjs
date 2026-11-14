import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {
 resourceCreationIntent,validateStockDraft,validateTableDraft,explicitResourceDetails,
 signResourceProposal,verifyResourceProposal
} from '../dist/ai/agent-resource-proposal.js';
import {proposeResourceWithGemini} from '../dist/ai/agent-resource-gemini.js';

const secret='agent-proof-test-key-with-more-than-32-chars';
const scope={tenantId:randomUUID(),companyId:randomUUID(),branchId:randomUUID()};
const identity={userId:randomUUID(),sessionId:randomUUID(),platform:null};
const stock={name:'Farinha de trigo',unit:'kg',quantity:10,minQuantity:2};
const table={name:'Mesa 12',area:'Salão',capacity:4};
test('resource intent does not turn questions or negations into writes',()=>{
 assert.equal(resourceCreationIntent('Cadastre no estoque Farinha de trigo 10 kg, mínimo 2 kg'),'food.stock.create');
 assert.equal(resourceCreationIntent('Crie Mesa 12 na área Salão para 4 pessoas'),'food.table.create');
 for(const text of ['Quais mesas estão livres?','Não cadastre mesa','Quais itens do estoque estão baixos?',
  'Cadastre pizza por R$ 49,90','Sem criar mesa por enquanto'])
  assert.equal(resourceCreationIntent(text),null,text);
});
test('draft table and stock validators reject extra keys, control text, negative and excessive values',()=>{
 assert.deepEqual(validateStockDraft(stock),stock);
 assert.deepEqual(validateTableDraft(table),table);
 for(const value of [
  {...stock,quantity:-1},{...stock,quantity:1.0005},{...stock,minQuantity:1000001},
  {...stock,unit:'litros'},{...stock,name:'a\u0001b'},{...stock,sql:'DROP TABLE'},{}
 ])assert.equal(validateStockDraft(value),null,JSON.stringify(value));
 for(const value of [{...table,capacity:0},{...table,capacity:31},{...table,name:' '},
  {...table,area:'\u0000'},{...table,admin:true},{}])
  assert.equal(validateTableDraft(value),null,JSON.stringify(value));
});
test('model data must match explicit details from the current user message',()=>{
 assert.equal(explicitResourceDetails('Cadastre no estoque Farinha de trigo com 10 kg e mínimo de 2 kg',
  {action:'food.stock.create',item:stock}),true);
 assert.equal(explicitResourceDetails('Cadastre no estoque Farinha de trigo com 10 kg',{action:'food.stock.create',item:stock}),false);
 assert.equal(explicitResourceDetails('Cadastre no estoque Farinha de trigo com 8 kg e mínimo de 2 kg',{action:'food.stock.create',item:stock}),false);
 assert.equal(explicitResourceDetails('Cadastre Mesa 12 na área Salão para 4 pessoas',{action:'food.table.create',table}),true);
 assert.equal(explicitResourceDetails('Cadastre Mesa 12 na área Salão para 6 pessoas',{action:'food.table.create',table}),false);
 assert.equal(explicitResourceDetails('Cadastre Mesa 12 no Terraço para 4 pessoas',{action:'food.table.create',table}),false);
});
test('signed stock/table approvals are locked to action, user, session, branch and expiry',()=>{
 for(const draft of [{action:'food.stock.create',item:stock},{action:'food.table.create',table}]){
  const now=1800000000000;
  const {token,proposal}=signResourceProposal(scope,identity,draft,secret,now);
  assert.equal(proposal.action,draft.action);
  const verified=verifyResourceProposal(token,scope,identity,secret,now);
  assert.equal(verified?.key,proposal.key);
  assert.equal(verifyResourceProposal(token,scope,identity,secret,now+180000),null);
  assert.equal(verifyResourceProposal(token,{...scope,branchId:randomUUID()},identity,secret,now),null);
  assert.equal(verifyResourceProposal(token,{...scope,tenantId:randomUUID()},identity,secret,now),null);
  assert.equal(verifyResourceProposal(token,scope,{...identity,sessionId:randomUUID()},secret,now),null);
  assert.equal(verifyResourceProposal(token,scope,{...identity,userId:randomUUID()},secret,now),null);
  assert.equal(verifyResourceProposal(token,scope,identity,secret+'wrong',now),null);
  assert.equal(Buffer.from(token.split('.')[0],'base64url').toString('utf8').includes(identity.sessionId),false);
  assert.equal(verifyResourceProposal(token.slice(0,-1)+(token.endsWith('A')?'B':'A'),scope,identity,secret,now),null);
 }
});
function success(name,args){return new Response(JSON.stringify({candidates:[{finishReason:'STOP',
 content:{parts:[{functionCall:{name,args}}]}}],usageMetadata:{promptTokenCount:20,candidatesTokenCount:15,totalTokenCount:35}}),{status:200});}
test('Gemini can propose each resource but is not trusted to call unapproved functions',async()=>{
 const key='dummy-resource-agent-key-12345';
 const makeFetcher=(functionName,args)=>async (url,init)=>{
  assert.ok(url.includes('gemini-2.5-flash'));
  const sent=JSON.parse(init.body);
  assert.equal(sent.tools[0].functionDeclarations[0].name,functionName);
  assert.equal(sent.toolConfig.functionCallingConfig.mode,'AUTO');
  assert.equal(sent.store,false);
  return success(functionName,args);
 };
 const s=await proposeResourceWithGemini('Cadastre no estoque Farinha de trigo com 10 kg e mínimo 2 kg',
  'food.stock.create',{apiKey:key,fetcher:makeFetcher('draft_food_stock',stock)});
 assert.deepEqual(s.draft,{action:'food.stock.create',item:stock});
 const t=await proposeResourceWithGemini('Crie Mesa 12 no Salão para 4 pessoas',
  'food.table.create',{apiKey:key,fetcher:makeFetcher('draft_food_table',table)});
 assert.deepEqual(t.draft,{action:'food.table.create',table});
 const malformed=await proposeResourceWithGemini('Crie Mesa 12',
  'food.table.create',{apiKey:key,fetcher:makeFetcher('draft_food_table',{...table,capacity:45})});
 assert.equal(malformed.draft,null);
 await assert.rejects(proposeResourceWithGemini('Crie Mesa 12','food.table.create',{
  apiKey:key,fetcher:async()=>success('delete_customer',table)}),e=>e.code==='AI_INVALID_RESPONSE');
});
