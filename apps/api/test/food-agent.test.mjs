import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {productCreationIntent,inputContainsExactPrice,validateAgentProduct,signFoodAgentProposal,verifyFoodAgentProposal} from '../dist/ai/agent-proposal.js';
import {proposeProductWithGemini} from '../dist/ai/agent-gemini.js';

const secret='testing-only-secret-with-at-least-thirty-two-bytes';
const scope={tenantId:randomUUID(),companyId:randomUUID(),branchId:randomUUID()};
const identity={userId:randomUUID(),sessionId:randomUUID(),platform:null};
const good={name:'Pizza Margherita',description:'',category:'Pizzas',priceCents:4990};
test('closed action detector requires explicit product creation, never generic questions or negatives',()=>{
 for(const prompt of ['Cadastre uma pizza por 49,90','Criar produto novo','adicione bebida ao cardápio'])
  assert.equal(productCreationIntent(prompt),true,prompt);
 for(const prompt of ['Quais pizzas vendem mais?','não crie uma pizza','Sem cadastrar produto','Transferir mesa 1','Apague o produto'])
  assert.equal(productCreationIntent(prompt),false,prompt);
});
test('product schema rejects arbitrary arguments, invalid prices and text injection',()=>{
 assert.deepEqual(validateAgentProduct(good),good);
 for(const bad of [
  {...good,priceCents:49.9},{...good,priceCents:0},{...good,priceCents:10000001},
  {...good,category:'Admin'},{...good,other:'DROP TABLE'},
  {...good,name:'bad\u0000name'},{...good,name:' '},{...good,description:'x'.repeat(121)},
  {...good,priceCents:'4990'},null,[],{},
 ])assert.equal(validateAgentProduct(bad),null,JSON.stringify(bad));
});
test('proposal is signed, scoped to tenant/company/branch and user/session, short-lived and idempotent',()=>{
 const now=1800000000000;
 const {token,proposal}=signFoodAgentProposal(scope,identity,good,secret,now);
 assert.equal(token.split('.').length,2);
 assert.equal(Buffer.from(token.split('.')[0],'base64url').toString('utf8').includes(identity.sessionId),false,'opaque token must not expose session id');
 assert.equal(proposal.action,'food.product.create');
 assert.equal(verifyFoodAgentProposal(token,scope,identity,secret,now)?.key,proposal.key);
 assert.equal(verifyFoodAgentProposal(token,scope,identity,secret,now+179999)?.key,proposal.key);
 assert.equal(verifyFoodAgentProposal(token,scope,identity,secret,now+180000),null);
 assert.equal(verifyFoodAgentProposal(token,{...scope,tenantId:randomUUID()},identity,secret,now),null);
 assert.equal(verifyFoodAgentProposal(token,{...scope,branchId:randomUUID()},identity,secret,now),null);
 assert.equal(verifyFoodAgentProposal(token,scope,{...identity,userId:randomUUID()},secret,now),null);
 assert.equal(verifyFoodAgentProposal(token,scope,{...identity,sessionId:randomUUID()},secret,now),null);
 assert.equal(verifyFoodAgentProposal(token,scope,identity,secret+'x',now),null);
 assert.equal(verifyFoodAgentProposal(token.slice(0,-1)+(token.endsWith('A')?'B':'A'),scope,identity,secret,now),null);
 assert.equal(verifyFoodAgentProposal('not-a-token',scope,identity,secret,now),null);
});
const ok=(content,reason='STOP')=>new Response(JSON.stringify({candidates:[{finishReason:reason,content:{parts:content}}],usageMetadata:{promptTokenCount:30,candidatesTokenCount:20,totalTokenCount:50}}),{status:200});
test('Gemini uses allowlisted function calling, validates output and never receives database access',async()=>{
 const key='dummy-key-not-for-production-1234';
 const fetcher=async(url,opts)=>{
  assert.ok(url.endsWith('/gemini-2.5-flash:generateContent'));
  assert.equal(opts.headers['x-goog-api-key'],key);
  assert.ok(!opts.body.includes(key));
  const body=JSON.parse(opts.body);
  assert.equal(body.store,false);
  assert.equal(body.tools[0].functionDeclarations[0].name,'draft_food_product');
  assert.equal(body.toolConfig.functionCallingConfig.mode,'AUTO');
  assert.deepEqual(body.tools[0].functionDeclarations[0].parameters.required,['name','description','category','priceCents']);
  return ok([{functionCall:{name:'draft_food_product',args:good}}]);
 };
 const output=await proposeProductWithGemini('Cadastre pizza por R$ 49,90',{apiKey:key,fetcher});
 assert.deepEqual(output.product,good);
 assert.equal(output.model,'gemini-2.5-flash');
 assert.equal(output.tokenUsage.totalTokens,50);
});
test('Gemini returns clarification when data is missing or refuses malformed tool calls',async()=>{
 const key='dummy-key-not-for-production-1234';
 const request=fetcher=>proposeProductWithGemini('Cadastre pizza',{apiKey:key,fetcher});
 const incomplete=await request(async()=>ok([{text:'Qual seria o preço?'}]));
 assert.equal(incomplete.product,null);
 assert.match(incomplete.clarification,/preço/i);
 const bad=await request(async()=>ok([{functionCall:{name:'draft_food_product',args:{...good,priceCents:'4990'}}}]));
 assert.equal(bad.product,null);
 await assert.rejects(request(async()=>ok([{functionCall:{name:'delete_company',args:good}}])),e=>e.code==='AI_INVALID_RESPONSE');
 await assert.rejects(request(async()=>ok([{functionCall:{name:'draft_food_product',args:good}},{functionCall:{name:'draft_food_product',args:good}}])),e=>e.code==='AI_INVALID_RESPONSE');
 await assert.rejects(request(async()=>ok([{text:'Cadastro feito!'}],'MAX_TOKENS')),e=>e.code==='AI_INCOMPLETE_RESPONSE');
 await assert.rejects(request(async()=>new Response('x'.repeat(33000),{status:200})),e=>e.code==='AI_PROVIDER_UNAVAILABLE');
});

test('agent requires explicitly quoted BRL price matching model proposal, never invented value',()=>{
 for(const [prompt,cents] of [
   ['Cadastre pizza por R$ 49,90',4990],
   ['Criar bebida com preço de 12,50',1250],
   ['Cadastre produto por 50',5000],
   ['Produto com preço de R$ 1.234,56',123456],
 ])assert.equal(inputContainsExactPrice(prompt,cents),true,prompt);
 for(const [prompt,cents] of [
   ['Cadastre pizza sem preço',4990],
   ['Crie produto por R$ 49,90',4991],
   ['Um número de mesa 49',4900],
   ['Informe o preço depois',1000],
 ])assert.equal(inputContainsExactPrice(prompt,cents),false,prompt);
});
