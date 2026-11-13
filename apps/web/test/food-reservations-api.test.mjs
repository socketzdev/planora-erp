import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReservation,createFoodReservation,rescheduleFoodReservation,
  transitionFoodReservation,getFoodReservations} from '../src/food-reservations-api.mjs';
const tenant='11111111-1111-4111-8111-111111111111',companyId='22222222-2222-4222-8222-222222222222';
const table='33333333-3333-4333-8333-333333333333',rid='44444444-4444-4444-8444-444444444444';
const company={tenantId:tenant,id:companyId},branch='55555555-5555-4555-8555-555555555555';
const start='2026-12-20T15:00:00.000Z',end='2026-12-20T16:30:00.000Z';
const input={tableId:table,customerName:' Maria ',phone:'(11) 99999-8888',
  partySize:4,startsAt:start,endsAt:end,notes:'Aniversário'};
test('reserva só aceita horários íntegros e contatos válidos',()=>{
  assert.deepEqual(normalizeReservation(input),{...input,customerName:'Maria',phone:'11999998888'});
  assert.equal(normalizeReservation({...input,endsAt:start}),null);
  assert.equal(normalizeReservation({...input,endsAt:'2026-12-21T02:00:00.000Z'}),null);
  assert.equal(normalizeReservation({...input,tableId:'xxx'}),null);
  assert.equal(normalizeReservation({...input,phone:'2'}),null);
});
test('cadastro usa escopo, normalização, origem do browser e chave idempotente',async()=>{
  let captured;
  const mocked=async(url,options)=>{captured={url,options};return {ok:true,json:async()=>({
    id:rid,status:'booked',revision:1,replayed:false
  })}};
  assert.equal((await createFoodReservation(mocked,company,branch,input,rid)).id,rid);
  assert.ok(captured.url.includes('/food/reservations'));
  assert.equal(captured.options.credentials,'include');
  assert.equal(captured.options.headers['idempotency-key'],rid);
  assert.equal(JSON.parse(captured.options.body).phone,'11999998888');
});
test('remarcação e encerramento usam ações específicas com revisão',async()=>{
  const calls=[];
  const mocked=async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    return {ok:true,json:async()=>url.endsWith('/reschedule')
      ?{status:'booked',revision:2,replayed:false}
      :{status:'cancelled',revision:3,replayed:false}};
  };
  assert.equal((await rescheduleFoodReservation(mocked,company,branch,rid,{
    tableId:table,startsAt:start,endsAt:end,expectedRevision:1})).revision,2);
  assert.equal((await transitionFoodReservation(mocked,company,branch,rid,'cancelled',2)).status,'cancelled');
  assert.deepEqual(calls.map(x=>x.body.expectedRevision),[1,2]);
  await assert.rejects(transitionFoodReservation(mocked,company,branch,rid,'booked',2),
    e=>e.code==='INVALID_RESERVATION');
});
test('não aceita lista quebrada ou leitura sem revisão/identidade',async()=>{
  const reservation={id:rid,tableId:table,tableName:'Mesa 3',customerName:'Maria',phone:'11999998888',
    partySize:4,startsAt:start,endsAt:end,notes:'',status:'booked',revision:1,createdAt:start};
  const mocked=async()=>({ok:true,json:async()=>({
    reservations:[reservation],canManage:true,hasMore:false,from:'2026-12-20',days:14,timezone:'America/Sao_Paulo'})});
  assert.equal((await getFoodReservations(mocked,company,branch,'2026-12-20')).reservations.length,1);
  const invalid=async()=>({ok:true,json:async()=>({
    reservations:[{...reservation,revision:0}],canManage:true,hasMore:false,
    from:'2026-12-20',days:14,timezone:'America/Sao_Paulo'})});
  await assert.rejects(getFoodReservations(invalid,company,branch,'2026-12-20'),
    e=>e.code==='INVALID_RESPONSE');
});
