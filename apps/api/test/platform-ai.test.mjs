import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeOps} from '../dist/ai/platform.js';
import {generateGemini} from '../dist/ai/gemini.js';

const key='not-a-real-key-for-unit-tests-only';
const input={message:'Quantas empresas aguardam?',consent:true,history:[]};
test('snapshot administrativo envia apenas métricas e jobs de escopo limitado',()=>{
  const context=sanitizeOps({
    serverTime:'2026-11-13T13:00:00Z',summary:{companies:8,activeCompanies:5,pendingCompanies:3,secret:'DO_NOT_SEND'},
    jobs:[{companyName:'Empresa Demo',state:'queued',tenantStatus:'pending',attempts:30,
      blockedReason:'sensitive',tenantId:'private-id',steps:[{step:'owner',state:'completed',secret:'hidden'}]}],
    accessToken:'sensitive'
  });
  assert.equal(context.asOf,'2026-11-13T13:00:00Z');
  assert.deepEqual(context.summary,{companies:8,activeCompanies:5,pendingCompanies:3});
  assert.deepEqual(context.provisioningJobsSample,[{
    company:'Empresa Demo',state:'queued',tenantStatus:'pending',steps:[{stage:'owner',status:'completed'}]
  }]);
  const json=JSON.stringify(context);
  for(const word of ['DO_NOT_SEND','private-id','sensitive','blockedReason','accessToken','attempts'])
    assert.equal(json.includes(word),false,word);
});
test('Superadmin exige instrução de leitura da plataforma com modelo fixo',async()=>{
  const fetcher=async(url,options)=>{
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
    const payload=JSON.parse(options.body);
    assert.match(payload.systemInstruction.parts[0].text,/Modo Superadmin/);
    assert.match(payload.contents.at(-1).parts[0].text,/superadmin/);
    assert.ok(!options.body.includes(key));
    return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'Há 3 empresas pendentes.'}]}}]}),{status:200});
  };
  const result=await generateGemini(input,{summary:{pendingCompanies:3}},{apiKey:key,fetcher,contextKind:'plataforma'});
  assert.equal(result.answer,'Há 3 empresas pendentes.');
});
