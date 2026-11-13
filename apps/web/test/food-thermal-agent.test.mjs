import test from 'node:test';
import assert from 'node:assert/strict';
import {printWithLocalAgent} from '../src/food-thermal-agent.mjs';
const id='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
const job={id,sessionId:sid,payload:{sessionId:sid,tableName:'Mesa 01',tableArea:'Salao',items:[{id,quantity:2,name:'Pizza',notes:''}]}};
const key='test-secret-long-enough-for-tests-000';
test('agent local recebe somente via e tentativa explícita, sem credenciais de sessão',async()=>{
  let called;
  const fake=async(url,options)=>{called={url,options};return {ok:true,json:async()=>({state:'sent_to_socket',physicalConfirmed:false})};};
  const reply=await printWithLocalAgent(fake,job,'58',key,17841,sid);
  assert.equal(reply.physicalConfirmed,false);
  assert.equal(called.url,'http://127.0.0.1:17841/print');
  assert.equal(called.options.headers['x-planora-print-key'],key);
  assert.deepEqual(JSON.parse(called.options.body),{jobId:id,attemptId:sid,paperSize:'58',job});
  assert.equal('credentials'in called.options,false);
});
test('falha de rede ou tentativa repetida não é convertida em impressão física',async()=>{
  await assert.rejects(printWithLocalAgent(async()=>{throw Error('timeout');},job,'80',key,17841,sid),e=>e.code==='AGENT_UNREACHABLE');
  await assert.rejects(printWithLocalAgent(async()=>({ok:false,json:async()=>({code:'ATTEMPT_ALREADY_USED'})}),job,'80',key,17841,sid),e=>e.code==='ATTEMPT_ALREADY_USED');
  await assert.rejects(printWithLocalAgent(async()=>({ok:true,json:async()=>({state:'sent_to_socket',physicalConfirmed:true})}),job,'80',key,17841,sid),e=>e.code==='UNKNOWN_PRINT_STATUS');
});
test('rejeita configuração insegura sem enviar dados',async()=>{
  let calls=0;const fake=async()=>{calls++;return null};
  await assert.rejects(printWithLocalAgent(fake,job,'80','short',17841,sid),e=>e.code==='INVALID_INPUT');
  await assert.rejects(printWithLocalAgent(fake,job,'90',key,17841,sid),e=>e.code==='INVALID_INPUT');
  await assert.rejects(printWithLocalAgent(fake,job,'58',key,80,sid),e=>e.code==='INVALID_INPUT');
  assert.equal(calls,0);
});
