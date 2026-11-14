import test from 'node:test';
import assert from 'node:assert/strict';
import {listFoodPartialReceipts,recordFoodPartialReceipt,reverseFoodPartialReceipt} from '../src/food-partial-api.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',
 c='33333333-3333-4333-8333-333333333333',key='44444444-4444-4444-8444-444444444444';
const comp={tenantId:a,id:b},base='/api/tenant-contexts/'+a+'/companies/'+b+'/branches/'+c+
 '/food/tables/'+b+'/session/partial-receipts';
const response=(data,status=200)=>({ok:status<400,status,json:async()=>data});
test('consulta recebimentos por sessão e valida saldo sem cache',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});return response({state:'awaiting_bill',
  totalCents:6000,paidCents:2000,remainingCents:4000,
  receipts:[{id:key,method:'pix',amountCents:2000,createdAt:'2026-11-13T01:00:00Z',
    receivedBy:'Caixa',reversedAt:null,reversalReason:null}]});};
 const data=await listFoodPartialReceipts(fetcher,comp,c,b,key);
 assert.equal(data.remainingCents,4000);
 assert.equal(calls[0].url,base+'?sessionId='+key);
 assert.equal(calls[0].options.credentials,'include');
 assert.equal(calls[0].options.cache,'no-store');
});
test('receber parcela usa chave UUID estável e não encaminha segredo da impressora',async()=>{
 let x;const fetcher=async(url,options)=>{x={url,options};return response({id:key,state:'awaiting_bill',
  replayed:false,amountCents:2000,totalCents:6000,paidCents:2000,remainingCents:4000});};
 const data=await recordFoodPartialReceipt(fetcher,comp,c,b,key,'cash',2000,key);
 assert.equal(data.replayed,false);
 assert.equal(x.url,base);
 assert.equal(x.options.headers['idempotency-key'],key);
 assert.deepEqual(JSON.parse(x.options.body),{sessionId:key,method:'cash',amountCents:2000});
});
test('estorno exige motivo e confirmação fora do sistema, sem apagar recibo',async()=>{
 let calls=0;const fetcher=async(url,options)=>{calls++;assert.ok(url.endsWith('/'+key+'/reverse'));
  assert.deepEqual(JSON.parse(options.body),{sessionId:key,reason:'Dinheiro devolvido ao cliente'});
  return response({id:key,state:'reversed',replayed:false,paidCents:0,remainingCents:6000,totalCents:6000});};
 await assert.rejects(reverseFoodPartialReceipt(fetcher,comp,c,b,key,key,'curto'),e=>e.code==='INVALID_REVERSAL');
 assert.equal(calls,0);
 assert.equal((await reverseFoodPartialReceipt(fetcher,comp,c,b,key,key,
   'Dinheiro devolvido ao cliente')).state,'reversed');
 assert.equal(calls,1);
});
test('resposta inconsistente não vira quitação falsa',async()=>{
 const bad=async()=>response({state:'closed',replayed:true,paidCents:5000,remainingCents:0,totalCents:6000,id:key,amountCents:2000});
 await assert.rejects(recordFoodPartialReceipt(bad,comp,c,b,key,'pix',2000,key),e=>e.code==='INVALID_RESPONSE');
 await assert.rejects(listFoodPartialReceipts(async()=>response({
  state:'awaiting_bill',totalCents:5000,paidCents:5500,remainingCents:0,receipts:[]}),comp,c,b,key),
  e=>e.code==='INVALID_RESPONSE');
});
