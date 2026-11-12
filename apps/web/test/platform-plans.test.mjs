import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPlanSnapshot,validatePlanDraft,getCommercialPlans,saveCommercialPlan} from '../src/platform-plans.mjs';
const draft={id:null,code:'food-essencial',name:'Essencial',description:'Plano básico',priceCents:9900,billingPeriod:'monthly',state:'draft',expectedVersion:0};
const plan={...draft,id:'00000000-0000-0000-0000-000000000001',currency:'BRL',version:1,createdAt:'2026-11-12T04:00:00Z',updatedAt:'2026-11-12T04:00:00Z'};
const snap={serverTime:'2026-11-12T04:00:00Z',plans:[plan],summary:{total:1,draft:1,published:0,archived:0},events:[]};
test('planos rejeitam preços não inteiros e dados inventados',()=>{
  assert.deepEqual(validatePlanDraft(draft),draft);
  assert.equal(validatePlanDraft({...draft,priceCents:10.5}),null);
  assert.equal(validatePlanDraft({...draft,code:'plan<script>'}),null);
  assert.equal(validPlanSnapshot(snap),true);
  assert.equal(validPlanSnapshot({...snap,summary:{...snap.summary,total:10}}),false);
  assert.equal(validPlanSnapshot({...snap,plans:[{...plan,currency:'USD'}]}),false);
});
test('consulta comercial exige API válida e sem cache',async()=>{
  let opt;
  assert.deepEqual(await getCommercialPlans(async(_url,options)=>{opt=options;return {ok:true,status:200,json:async()=>snap}}),snap);
  assert.equal(opt.cache,'no-store');
  await assert.rejects(getCommercialPlans(async()=>({ok:true,status:200,json:async()=>({plans:[]})})),e=>e.code==='INVALID_RESPONSE');
});
test('edição envia chave e ator e valida retorno real',async()=>{
  let options;
  const data=await saveCommercialPlan(async(_url,opts)=>{options=opts;return {ok:true,status:201,json:async()=>({plan,replayed:false})}},
    draft,'admin-1','00000000-0000-0000-0000-000000000001');
  assert.equal(data.plan.priceCents,9900);
  assert.equal(options.headers['x-planora-actor'],'admin-1');
  assert.equal(options.headers['idempotency-key'],'00000000-0000-0000-0000-000000000001');
  assert.deepEqual(JSON.parse(options.body),draft);
});
