import {test} from 'node:test';
import assert from 'node:assert/strict';
import {claimFoodPrint,reportFoodPrint,dispatchThermalJob} from '../src/food-print-dispatch.mjs';
const company={tenantId:'11111111-1111-4111-8111-111111111111',id:'22222222-2222-4222-8222-222222222222'};
const branchId='33333333-3333-4333-8333-333333333333',jobId='44444444-4444-4444-8444-444444444444';
const attemptId='55555555-5555-4555-8555-555555555555',terminalId='66666666-6666-4666-8666-666666666666';
test('reserva e registro usam cookie e terminal, nunca chave de impressora no backend',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push({url,options});
    return {ok:true,status:200,json:async()=>({state:url.endsWith('/report')?'sent_to_socket':'claimed',replayed:false})};
  };
  const printer=async(_,job,size,key,port,attempt)=>{assert.equal(job.id,jobId);assert.equal(key,'local-secret');assert.equal(attempt,attemptId)};
  const result=await dispatchThermalJob({fetcher,company,branchId,job:{id:jobId},attemptId,terminalId,
    paperSize:'58',key:'local-secret',port:17841,printer});
  assert.equal(result.physicalConfirmed,false);
  assert.ok(calls[0].url.endsWith('/dispatch'));
  assert.equal(calls[0].options.credentials,'include');
  assert.deepEqual(JSON.parse(calls[0].options.body),{attemptId,terminalId,manualRetry:false,reason:''});
  assert.deepEqual(JSON.parse(calls[1].options.body),{attemptId,state:'sent_to_socket'});
  assert.ok(calls.every(c=>!c.options.body.includes('local-secret')));
});
test('falha de socket é UNKNOWN e não inicia retry automático',async()=>{
  const calls=[];
  const fetcher=async(url,options)=>{
    calls.push({url,options});
    return {ok:true,status:200,json:async()=>({state:url.endsWith('/report')?'unknown':'claimed',replayed:false})};
  };
  await assert.rejects(dispatchThermalJob({fetcher,company,branchId,job:{id:jobId},
    attemptId,terminalId,paperSize:'80',key:'secret',port:17841,
    printer:async()=>{throw new Error('PRINTER_TIMEOUT');}}),/PRINTER_TIMEOUT/);
  assert.deepEqual(JSON.parse(calls[1].options.body),{attemptId,state:'unknown'});
  assert.equal(calls.length,2);
});
test('não envia à impressora quando outro terminal já reservou a via',async()=>{
  let printed=false;
  const fetcher=async()=>({ok:false,status:409,json:async()=>({code:'ALREADY_DISPATCHED'})});
  await assert.rejects(dispatchThermalJob({fetcher,company,branchId,job:{id:jobId},
    attemptId,terminalId,paperSize:'80',key:'secret',port:17841,
    printer:async()=>{printed=true;}}),e=>e.code==='ALREADY_DISPATCHED');
  assert.equal(printed,false);
});
test('tentativa manual exige justificativa e reporte rejeita estado impresso',async()=>{
  let count=0;const fetcher=async()=>{count++;return null};
  await assert.rejects(claimFoodPrint(fetcher,company,branchId,jobId,attemptId,terminalId,true,'curto'),
    e=>e.code==='INVALID_DISPATCH');
  await assert.rejects(reportFoodPrint(fetcher,company,branchId,jobId,attemptId,'printed'),
    e=>e.code==='INVALID_DISPATCH');
  assert.equal(count,0);
});
