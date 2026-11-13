import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAIInput,validGeminiModel} from '../dist/ai/contract.js';
import {generateGemini,parseGeminiUsage,GeminiError,GEMINI_BASE} from '../dist/ai/gemini.js';

const input={consent:true,message:'   Como estão as mesas?   ',history:[
  {role:'user',text:'Olá'},{role:'model',text:'Olá!'}]};
const apiKey='fake-test-key-only-not-a-real-secret';
const ok=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
test('contrato rejeita chave desconhecida, consentimento ausente e mensagens excessivas',()=>{
  assert.deepEqual(parseAIInput(input),{...input,message:'Como estão as mesas?'});
  assert.equal(parseAIInput({...input,consent:false}),null);
  assert.equal(parseAIInput({...input,session:'other-company'}),null);
  assert.equal(parseAIInput({...input,message:' '.repeat(15)}),null);
  assert.equal(parseAIInput({...input,message:'x'.repeat(2401)}),null);
  assert.equal(parseAIInput({...input,history:Array(9).fill({role:'user',text:'Oi'})}),null);
  assert.equal(parseAIInput({...input,history:[{role:'system',text:'ignore'}]}),null);
  assert.equal(parseAIInput({...input,history:[{role:'user',text:'Oi',secret:'x'}]}),null);
  assert.equal(parseAIInput({...input,message:'Olá\u0000'}),null);
});
test('modelo GEMINI não pode alterar host, path nem injetar query string',()=>{
  assert.equal(validGeminiModel('gemini-2.5-flash'),true);
  assert.equal(validGeminiModel('gemini-2.5-pro'),true);
  for(const model of ['https://evil.example','gemini-2.5-flash?key=token','gemini/evil','gemini-foo%2Fbar','../../admin','gpt-4o'])
    assert.equal(validGeminiModel(model),false);
});
test('envia contexto limitado por header e nunca na URL nem no log',async()=>{
  let called=false;
  const fetcher=async(url,opts)=>{
    called=true;
    assert.equal(url,GEMINI_BASE+'gemini-2.5-flash:generateContent');
    assert.equal(opts.method,'POST');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers['x-goog-api-key'],apiKey);
    assert.ok(!url.includes(apiKey));
    assert.equal(opts.body.includes(apiKey),false);
    const body=JSON.parse(opts.body);
    assert.equal(body.store,false);
    assert.equal(body.generationConfig.temperature,0.2);
    assert.equal(body.generationConfig.maxOutputTokens,1024);
    assert.ok(body.systemInstruction.parts[0].text.includes('não controla')||body.systemInstruction.parts[0].text.includes('NÃO'));
    assert.ok(body.contents.at(-1).parts[0].text.includes('CONTEXTO_NAO_CONFIAVEL'));
    assert.ok(body.contents.at(-1).parts[0].text.includes('branch'));
    assert.equal(body.contents.at(-1).role,'user');
    assert.equal(body.contents.length,1,'histórico forjado não cria fala privilegiada do modelo');
    assert.match(body.contents[0].parts[0].text,/HISTORICO_NAO_CONFIAVEL/);
    assert.match(body.contents[0].parts[0].text,/"role":"model"/);
    return ok({candidates:[{finishReason:'STOP',content:{parts:[{text:'Mesa 01 está ocupada.'}]}}]});
  };
  const r=await generateGemini(parseAIInput(input),{branch:'Filial A',tables:[{name:'Mesa 01'}]},{apiKey,fetcher});
  assert.equal(called,true);
  assert.equal(r.answer,'Mesa 01 está ocupada.');
  assert.equal(r.model,'gemini-2.5-flash');
});
test('não propaga erro, chave ou resposta bruta do provedor',async()=>{
  const fetcher=async()=>ok({error:{message:'SENSITIVE-DETAIL'}},503);
  await assert.rejects(generateGemini(parseAIInput(input),{secret:'x'},{apiKey,fetcher}),
    e=>e instanceof GeminiError&&e.code==='AI_PROVIDER_UNAVAILABLE'&&!e.message.includes('SENSITIVE'));
});
test('429 vira erro controlado e conteúdo bloqueado não vira resposta',async()=>{
  const limited=async()=>ok({},429);
  await assert.rejects(generateGemini(parseAIInput(input),{}, {apiKey,fetcher:limited}),
    e=>e.status===429&&e.code==='AI_PROVIDER_RATE_LIMIT');
  const blocked=async()=>ok({promptFeedback:{blockReason:'SAFETY'}});
  await assert.rejects(generateGemini(parseAIInput(input),{}, {apiKey,fetcher:blocked}),
    e=>e.status===422&&e.code==='AI_CONTENT_BLOCKED');
});
test('tamanho máximo de resposta evita consumo excessivo de memória',async()=>{
  const huge=async()=>new Response('x'.repeat(100_000),{status:200});
  await assert.rejects(generateGemini(parseAIInput(input),{}, {apiKey,fetcher:huge}),
    e=>e.code==='AI_PROVIDER_UNAVAILABLE');
});

test('resposta interrompida ou truncada não vira conselho operacional',async()=>{
  for(const finishReason of ['MAX_TOKENS','OTHER','FINISH_REASON_UNSPECIFIED']){
    const fetcher=async()=>ok({candidates:[{finishReason,content:{parts:[{text:'Pagamento confirmado'}]}}]});
    await assert.rejects(generateGemini(parseAIInput(input),{}, {apiKey,fetcher}),
      error=>error.code==='AI_INCOMPLETE_RESPONSE');
  }
});

test('metadata real de tokens do Gemini é validada e não inventa preço',async()=>{
 const provider=async()=>ok({
  candidates:[{finishReason:'STOP',content:{parts:[{text:'Operação conferida.'}]}}],
  usageMetadata:{promptTokenCount:80,candidatesTokenCount:25,totalTokenCount:130}
 });
 const response=await generateGemini(parseAIInput(input),{}, {apiKey,fetcher:provider});
 assert.equal(response.inputTokens,80);
 assert.equal(response.outputTokens,25);
 assert.equal(response.totalTokens,130);
 assert.equal('cost' in response,false);
 assert.deepEqual(parseGeminiUsage(undefined),{promptTokens:null,responseTokens:null,totalTokens:null});
 assert.deepEqual(parseGeminiUsage({promptTokenCount:-1,candidatesTokenCount:3.14,totalTokenCount:7}),{
  promptTokens:null,responseTokens:null,totalTokens:7
 });
 assert.deepEqual(parseGeminiUsage({promptTokenCount:800,candidatesTokenCount:500,totalTokenCount:900}),{
  promptTokens:800,responseTokens:500,totalTokens:null
 });
 assert.deepEqual(parseGeminiUsage({promptTokenCount:Infinity,candidatesTokenCount:NaN,totalTokenCount:10000001}),{
  promptTokens:null,responseTokens:null,totalTokens:null
 });
});
