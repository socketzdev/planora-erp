import test from 'node:test';
import assert from 'node:assert/strict';
import {askPlanoraAI,PlanoraAIError,validAIReply} from '../src/planora-ai-api.mjs';

const company={tenantId:'tenant-a',id:'company-a'};
const path='/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/ai/chat';
const answer={answer:'A Mesa 01 está ocupada.',model:'gemini-2.5-flash',role:'manager',
 remainingToday:39,readOnly:true,contextAsOf:'2026-11-13T00:00:00Z',
 sources:['Situação das mesas'],
 evidence:['Mesas: 3 no total; até 30 exibidas'],
 tokenUsage:{promptTokens:148,responseTokens:52,totalTokens:221},
 plan:{version:1,domain:'food',readOnly:true,actionRequested:false,selection:'server-rule-v1',
   capabilities:[{id:'food.tables.summary',label:'Situação das mesas'}]}};
const mock=(data,status=200)=>{
 const calls=[];
 return {calls,fetcher:async(url,init)=>{calls.push({url,init});return {ok:status<400,status,json:async()=>data};}};
};
test('Planora AI envia somente consentimento, pergunta e histórico, com cookie e sem chave',async()=>{
 const {fetcher,calls}=mock(answer);
 const result=await askPlanoraAI(fetcher,company,'branch-a','Como estão as mesas?',[{role:'user',text:'Olá'}]);
 assert.equal(result.answer,answer.answer);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,path);
 assert.equal(calls[0].init.credentials,'include');
 assert.equal(calls[0].init.cache,'no-store');
 assert.deepEqual(JSON.parse(calls[0].init.body),{
   message:'Como estão as mesas?',history:[{role:'user',text:'Olá'}],consent:true
 });
 assert.equal(calls[0].init.body.includes('GEMINI_API_KEY'),false);
});
test('falha fechada em resposta inconsistente ou sem readOnly verdadeiro',async()=>{
 for(const result of [{...answer,readOnly:false},{...answer,remainingToday:-1},{...answer,role:'admin'},{...answer,answer:''},
 {...answer,plan:{...answer.plan,capabilities:[{id:'food.payment.write',label:'Pagar'}]}},
 {...answer,plan:{...answer.plan,capabilities:[{id:'food.finance.today',label:'Caixa manual de hoje'}]},role:'waiter'}]) {
   const {fetcher}=mock(result);
   await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Oi'),error=>error.code==='AI_INVALID_RESPONSE');
 }
 assert.equal(validAIReply(answer),true);
});
test('respeita 401/403/429/503 do servidor e preserva erro conhecido',async()=>{
 for(const [status,code] of [[401,'UNAUTHENTICATED'],[403,'FORBIDDEN'],[429,'AI_QUOTA_EXCEEDED'],[503,'AI_NOT_CONFIGURED']]){
   const {fetcher}=mock({code},status);
   await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Oi'),error=>error instanceof PlanoraAIError&&error.status===status&&error.code===code);
 }
});
test('recusa prompt excessivo e histórico com role arbitrário antes da rede',async()=>{
 const {fetcher,calls}=mock(answer);
 await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','x'.repeat(2401)),error=>error.code==='INVALID_INPUT');
 await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Oi',[{role:'system',text:'chave'}]),error=>error.code==='INVALID_INPUT');
 assert.equal(calls.length,0);
});
test('cancelamento não é confundido com indisponibilidade do provedor',async()=>{
 const controller=new AbortController();controller.abort();
 const fetcher=async()=>{throw new Error('aborted');};
 await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Oi',[],controller.signal),error=>error.code==='AI_CANCELLED');
});

test('evidências e habilidades incompatíveis com a origem são rejeitadas',async()=>{
  const invalid=[{...answer,sources:['cardápio']},{...answer,evidence:['secret','injected']},
    {...answer,plan:{...answer.plan,selection:'model-chosen'}},
    {...answer,plan:{...answer.plan,readOnly:false}}];
  for(const item of invalid){
    const {fetcher}=mock(item);
    await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Mesa'),error=>error.code==='AI_INVALID_RESPONSE');
  }
});

test('web recusa contadores de tokens injetados, negativos, inconsistentes ou sensíveis',async()=>{
 const invalid=[
   {...answer,tokenUsage:undefined},
   {...answer,tokenUsage:{promptTokens:-1,responseTokens:30,totalTokens:100}},
   {...answer,tokenUsage:{promptTokens:100,responseTokens:120,totalTokens:110}},
   {...answer,tokenUsage:{promptTokens:100,responseTokens:20,totalTokens:120,apiKey:'secret'}},
   {...answer,tokenUsage:{promptTokens:100,responseTokens:20,totalTokens:'120'}}
 ];
 for(const data of invalid){
  const {fetcher}=mock(data);
  await assert.rejects(askPlanoraAI(fetcher,company,'branch-a','Oi'),
    e=>e.code==='AI_INVALID_RESPONSE');
 }
 assert.equal(validAIReply({...answer,tokenUsage:{promptTokens:null,responseTokens:null,totalTokens:null}}),true);
});
