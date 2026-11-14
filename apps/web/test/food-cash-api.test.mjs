import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCashCents,getCashShifts,openCashShift,moveCashShift,closeCashShift} from '../src/food-cash-api.mjs';
const t='11111111-1111-4111-8111-111111111111',c='22222222-2222-4222-8222-222222222222',b='33333333-3333-4333-8333-333333333333',shiftId='44444444-4444-4444-8444-444444444444';
const company={tenantId:t,id:c};
test('centavos pt-BR: não perder fração, não aceitar notação ambígua',()=>{
  assert.equal(parseCashCents('120,50'),12050);
  assert.equal(parseCashCents('0'),0);
  assert.equal(parseCashCents('0,05'),5);
  assert.equal(parseCashCents('123.456,78'),null);
  assert.equal(parseCashCents('-1'),null);
  assert.equal(parseCashCents('1,999'),null);
});
test('reproduz endpoint e chave de cada movimentação',async()=>{
  let last;
  const mocked=async(url,options)=>{last={url,options};return {ok:true,json:async()=>(
    url.endsWith('movements')?{id:shiftId,expectedCashCents:1250,replayed:false}:
    {id:shiftId,status:'open',replayed:false})}};
  assert.equal((await openCashShift(mocked,company,b,1000,shiftId)).status,'open');
  assert.equal(last.options.headers['idempotency-key'],shiftId);
  assert.equal(last.options.credentials,'include');
  assert.equal(JSON.parse(last.options.body).openingCashCents,1000);
  assert.equal((await moveCashShift(mocked,company,b,shiftId,'suprimento',250,'Troco',shiftId)).expectedCashCents,1250);
  assert.ok(last.url.endsWith('/cash-shifts/'+shiftId+'/movements'));
});
test('não aceita contas de turno com divergência matemática na resposta',async()=>{
  const fake=async()=>({ok:true,json:async()=>({canManage:true,shifts:[{
    id:shiftId,status:'open',openingCashCents:100,recordedCashCents:200,
    supplyCents:0,withdrawCents:0,refundCents:0,expectedCashCents:999,
    countedCashCents:null,differenceCents:null,openedAt:'2026-11-13T00:00:00Z',
    openedBy:'cashier',closedAt:null,closedBy:null
  }]})});
  await assert.rejects(getCashShifts(fake,company,b),e=>e.code==='INVALID_RESPONSE');
  await assert.rejects(closeCashShift(async()=>({ok:true,json:async()=>({replayed:false,totals:{status:'closed'}})}),
    company,b,shiftId,400),e=>e.code==='INVALID_RESPONSE');
});
test('não duplica recibo por retry se a API rejeitar',async()=>{
  await assert.rejects(openCashShift(async()=>({ok:false,status:409,json:async()=>({code:'SHIFT_ALREADY_OPEN'})}),
    company,b,100,shiftId),e=>e.code==='SHIFT_ALREADY_OPEN');
});
