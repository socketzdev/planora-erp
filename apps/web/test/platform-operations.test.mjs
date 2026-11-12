import test from 'node:test';
import assert from 'node:assert/strict';
import {getPlatformOperations,validOperations,exportOperationsCsv} from '../src/platform-operations.mjs';
const job={tenantId:'t',companyId:'c',companyName:'Borborema Pizzas',tenantStatus:'pending',state:'failed',
  blockedReason:null,lastErrorCode:'REGISTRATION_INVALID',attempts:5,
  nextAttemptAt:'2026-11-12T12:00:00Z',updatedAt:'2026-11-12T12:00:00Z',
  steps:[{step:'validate',state:'failed'},{step:'owner',state:'waiting'}]};
const summary={companies:1,activeCompanies:0,pendingCompanies:1,jobs:1,queued:0,running:0,retryWait:0,blocked:0,failed:1,completed:0};
const snapshot={serverTime:'2026-11-12T12:00:00Z',summary,jobs:[job],
  events:[{id:'evt',tenantId:'t',companyId:'c',companyName:'Borborema Pizzas',event:'failed',occurredAt:'2026-11-12T12:00:00Z'}]};
test('Centro de Operações valida snapshot real e rejeita indicadores incoerentes',()=>{
  assert.equal(validOperations(snapshot),true);
  assert.equal(validOperations({...snapshot,summary:{...summary,failed:2}}),false);
  assert.equal(validOperations({...snapshot,jobs:[{...job,state:'inventado'}]}),false);
  assert.equal(validOperations({...snapshot,events:[{...snapshot.events[0],event:'fake'}]}),false);
  assert.equal(validOperations({...snapshot,jobs:[{...job,steps:[{step:'faço-magica',state:'waiting'}]}]}),false);
});
test('Centro de Operações consulta API protegida sem cache',async()=>{
  let url,opts;
  const fetcher=async (u,o)=>{url=u;opts=o;return {ok:true,status:200,json:async()=>snapshot};};
  assert.deepEqual(await getPlatformOperations(fetcher,undefined,50),snapshot);
  assert.equal(url,'/api/platform/operations?limit=50');
  assert.deepEqual({credentials:opts.credentials,cache:opts.cache},{credentials:'include',cache:'no-store'});
  await assert.rejects(getPlatformOperations(fetcher,undefined,0),e=>e.code==='INVALID_QUERY');
  await assert.rejects(getPlatformOperations(async()=>({ok:true,status:200,json:async()=>({...snapshot,summary:{...summary,failed:0}})})),e=>e.code==='INVALID_RESPONSE');
  await assert.rejects(getPlatformOperations(async()=>({ok:false,status:403,json:async()=>({code:'FORBIDDEN'})})),e=>e.status===403);
});
test('Exportação CSV escapa aspas e fórmulas, apenas com registros recebidos',()=>{
  const csv=exportOperationsCsv([{...job,companyName:'=SUM(1+2) "Loja"'}]);
  assert.ok(csv.startsWith('\ufeff'));
  assert.match(csv,/\x27=SUM\(1\+2\) ""Loja""/);
  assert.ok(csv.includes('REGISTRATION_INVALID'));
});
