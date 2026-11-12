import {test} from 'node:test';import assert from 'node:assert/strict';
import {validateContractDraft,validContractSnapshot,searchCompanyForContract,saveCommercialContract} from '../src/platform-contracts.mjs';
const tenantId='00000000-0000-0000-0000-000000000001',companyId='00000000-0000-0000-0000-000000000002',planId='00000000-0000-0000-0000-000000000003';
const draft={tenantId,companyId,planId,status:'trial',trialDays:14,expectedVersion:0};
const item={...draft,companyName:'Pizzaria',planName:'Food',priceCents:9900,currency:'BRL',billingPeriod:'monthly',
  effectiveStatus:'trial',trialEndsAt:'2026-12-02T00:00:00Z',version:1,createdAt:'2026-11-12T00:00:00Z',updatedAt:'2026-11-12T00:00:00Z'};
const snapshot={serverTime:'2026-11-12T00:00:00Z',
  summary:{total:1,proposed:0,trial:1,expired:0,manual:0,cancelled:0},contracts:[item],events:[]};
test('contratos rejeitam status, expiração e dados inconsistentes',()=>{
  assert.deepEqual(validateContractDraft(draft),draft);
  assert.equal(validateContractDraft({...draft,trialDays:90.1}),null);
  assert.equal(validateContractDraft({...draft,status:'paid'}),null);
  assert.equal(validContractSnapshot(snapshot),true);
  assert.equal(validContractSnapshot({...snapshot,summary:{...snapshot.summary,total:3}}),false);
  assert.equal(validContractSnapshot({...snapshot,contracts:[{...item,effectiveStatus:'paid'}]}),false);
});
test('busca empresas reais pelo endpoint protegido',async()=>{
  const data=await searchCompanyForContract(async()=>({ok:true,status:200,json:async()=>({companies:[{tenantId,id:companyId,name:'Pizzaria'}],nextCursor:null})}),'Pizzaria');
  assert.equal(data[0].name,'Pizzaria');
});
test('contrato envia prova de autoria e tentativa sem preço controlado pelo navegador',async()=>{
  let opts;
  await saveCommercialContract(async(_url,options)=>{opts=options;return {ok:true,status:201,json:async()=>({contract:item,replayed:false})}},
    draft,'admin',tenantId);
  assert.deepEqual(JSON.parse(opts.body),draft);
  assert.equal(opts.headers['idempotency-key'],tenantId);
  assert.equal(opts.headers['x-planora-actor'],'admin');
});
