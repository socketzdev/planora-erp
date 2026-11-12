import test from 'node:test';import assert from 'node:assert/strict';
import {getFoodStaff,setFoodWaiter} from '../src/food-staff-api.mjs';
const company={tenantId:'tenant',id:'company'};
test('somente consulta fila de garçons autorizada, não inventa usuários',async()=>{
  let options;
  const users=await getFoodStaff(async(_url,opt)=>{options=opt;return {ok:true,status:200,json:async()=>({waiters:[{name:'Ana',email:'ana@example.test'}],count:1})}},company,'branch');
  assert.equal(users.waiters[0].name,'Ana');assert.equal(options.cache,'no-store');
  await assert.rejects(getFoodStaff(async()=>({ok:true,status:200,json:async()=>({waiters:[{name:'Ana',email:'x'}],count:1})}),company,'branch'),
    error=>error.code==='INVALID_RESPONSE');
});
test('atribuição garante email válido e envia só campos permitidos',async()=>{
  let body;
  const out=await setFoodWaiter(async(_url,opt)=>{body=opt.body;return {ok:true,status:200,json:async()=>({enabled:true,changed:true})}},
    company,'branch','  ANA@example.test  ',true);
  assert.equal(out.changed,true);assert.deepEqual(JSON.parse(body),{email:'ana@example.test',enabled:true});
  await assert.rejects(setFoodWaiter(async()=>{throw new Error('unexpected fetch');},company,'branch','bad\r\nBcc:spam',true),
    error=>error.code==='INVALID_STAFF');
});
