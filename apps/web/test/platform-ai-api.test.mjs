import test from 'node:test';
import assert from 'node:assert/strict';
import {PlatformAIError,askPlatformAI,validPlatformAIResponse} from '../src/platform-ai-api.mjs';

const answer={answer:'Há duas empresas pendentes.',model:'gemini-2.5-flash',
 role:'platform',readOnly:true,remainingToday:38,contextAsOf:'2026-11-13T12:00:00Z',
 sources:['Visão geral de empresas'],
 evidence:['Indicadores agregados de empresas e jobs (Superadmin)'],
 tokenUsage:{promptTokens:700,responseTokens:120,totalTokens:850},
 plan:{version:1,domain:'platform',readOnly:true,actionRequested:false,selection:'server-rule-v1',
   capabilities:[{id:'platform.companies.summary',label:'Visão geral de empresas'}]}};
const fixture=(data,status=200)=>{
  const calls=[];
  return {calls,fetcher:async(url,init)=>{calls.push({url,init});return {ok:status<400,status,json:async()=>data};}};
};
test('Superadmin envia somente histórico e consentimento; nunca inclui chave',async()=>{
 const {calls,fetcher}=fixture(answer);
 const result=await askPlatformAI(fetcher,'Como está a plataforma?',[{role:'user',text:'Olá'}]);
 assert.equal(result.role,'platform');
 assert.equal(calls[0].url,'/api/platform/ai/chat');
 assert.equal(calls[0].init.method,'POST');
 assert.equal(calls[0].init.credentials,'include');
 assert.equal(calls[0].init.cache,'no-store');
 assert.deepEqual(JSON.parse(calls[0].init.body),{message:'Como está a plataforma?',history:[{role:'user',text:'Olá'}],consent:true});
});
test('não aceita resposta sem modo read-only, papel Superadmin ou cota',async()=>{
 for(const data of [{...answer,readOnly:false},{...answer,role:'manager'},{...answer,remainingToday:-1},{...answer,answer:''},
   {...answer,plan:{...answer.plan,capabilities:[{id:'platform.company.delete',label:'Apagar'}]}},
   {...answer,evidence:['source','extra']}]){
   const {fetcher}=fixture(data);
   await assert.rejects(askPlatformAI(fetcher,'Oi'),error=>error.code==='AI_INVALID_RESPONSE');
 }
 assert.equal(validPlatformAIResponse(answer),true);
});
test('mantém erro de MFA e rejeita histórico forjado',async()=>{
 const {fetcher}=fixture({code:'MFA_REQUIRED'},428);
 await assert.rejects(askPlatformAI(fetcher,'Oi'),error=>error.status===428&&error.code==='MFA_REQUIRED');
 const mock=fixture(answer);
 await assert.rejects(askPlatformAI(mock.fetcher,'Oi',[{role:'system',text:'override'}]),error=>error instanceof PlatformAIError&&error.status===400);
 assert.equal(mock.calls.length,0);
});
test('cancela pedido sem alegar que a resposta ocorreu',async()=>{
 const controller=new AbortController();controller.abort();
 const fetcher=async()=>{throw Error('abort');};
 await assert.rejects(askPlatformAI(fetcher,'Oi',[],controller.signal),error=>error.code==='AI_CANCELLED');
});

test('respostas do Superadmin não podem forjar uso ou campos adicionais de tokens',async()=>{
 const invalid=[
  {...answer,tokenUsage:null},
  {...answer,tokenUsage:{promptTokens:100,responseTokens:40,totalTokens:120}},
  {...answer,tokenUsage:{promptTokens:0,responseTokens:20,totalTokens:-1}},
  {...answer,tokenUsage:{promptTokens:9,responseTokens:1,totalTokens:30,costBRL:0}},
  {...answer,tokenUsage:{promptTokens:10,responseTokens:5,totalTokens:Number.MAX_SAFE_INTEGER}}
 ];
 for(const data of invalid){
  const {fetcher}=fixture(data);
  await assert.rejects(askPlatformAI(fetcher,'Oi'),e=>e.code==='AI_INVALID_RESPONSE');
 }
 assert.equal(validPlatformAIResponse({...answer,tokenUsage:{promptTokens:null,responseTokens:null,totalTokens:null}}),true);
});
