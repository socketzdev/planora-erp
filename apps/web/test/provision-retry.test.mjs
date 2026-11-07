import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareProvisionRetry, finishProvisionRetry } from '../src/provision-retry.mjs';

function memoryStorage() {
  const values=new Map();
  return {get length(){return values.size;},key:index=>[...values.keys()][index] ?? null,getItem:key=>values.get(key) ?? null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
}
function locks() {
  let tail=Promise.resolve();
  return {request(_name,callback){const next=tail.then(callback);tail=next.then(()=>{},()=>{});return next;}};
}
const storageKey='planora.company.provision.tenant.company:actor:operator-a',viewer='operator-a';

test('a confirmação de uma aba preserva o resultado perdido em outra',async()=>{
  const shared=memoryStorage(),a=memoryStorage(),b=memoryStorage(),reopened=memoryStorage(),lock=locks();
  const [first,second]=await Promise.all([prepareProvisionRetry(a,shared,storageKey,viewer,lock),prepareProvisionRetry(b,shared,storageKey,viewer,lock)]);
  assert.equal(first.kind,'ready'); assert.deepEqual(first,second);
  assert.equal(await finishProvisionRetry(a,shared,storageKey,viewer,lock,first.key,'accepted'),true);
  assert.deepEqual(await prepareProvisionRetry(b,shared,storageKey,viewer,lock),first);
  assert.deepEqual(await prepareProvisionRetry(reopened,shared,storageKey,viewer,lock),first);
  assert.equal(await finishProvisionRetry(b,shared,storageKey,viewer,lock,second.key,'accepted'),true);
  assert.equal(await finishProvisionRetry(reopened,shared,storageKey,viewer,lock,first.key,'accepted'),true);
  const nextTab=memoryStorage();
  assert.deepEqual(await prepareProvisionRetry(nextTab,shared,storageKey,viewer,lock),{kind:'completed',key:first.key});
  const next=await prepareProvisionRetry(nextTab,shared,storageKey,viewer,lock,true);
  assert.equal(next.kind,'ready'); assert.notEqual(next.key,first.key);
});

test('conflito conserva a chave enquanto outra requisição ainda pode ser aceita',async()=>{
  const shared=memoryStorage(),a=memoryStorage(),b=memoryStorage(),reopened=memoryStorage(),lock=locks();
  const first=await prepareProvisionRetry(a,shared,storageKey,viewer,lock);
  await prepareProvisionRetry(b,shared,storageKey,viewer,lock);
  assert.equal(await finishProvisionRetry(a,shared,storageKey,viewer,lock,first.key,'conflict'),false);
  assert.deepEqual(await prepareProvisionRetry(reopened,shared,storageKey,viewer,lock),first);
});

test('nova intenção confirmada não reutiliza uma chave antiga restaurada por outra aba',async()=>{
  const shared=memoryStorage(),a=memoryStorage(),b=memoryStorage(),c=memoryStorage(),lock=locks();
  const first=await prepareProvisionRetry(a,shared,storageKey,viewer,lock);
  await prepareProvisionRetry(b,shared,storageKey,viewer,lock);
  await finishProvisionRetry(a,shared,storageKey,viewer,lock,first.key,'accepted');
  assert.deepEqual(await prepareProvisionRetry(c,shared,storageKey,viewer,lock),{kind:'completed',key:first.key});
  assert.deepEqual(await prepareProvisionRetry(b,shared,storageKey,viewer,lock),first);
  const next=await prepareProvisionRetry(c,shared,storageKey,viewer,lock,true);
  assert.equal(next.kind,'ready'); assert.notEqual(next.key,first.key);
  await finishProvisionRetry(b,shared,storageKey,viewer,lock,first.key,'accepted');
  assert.deepEqual(await prepareProvisionRetry(c,shared,storageKey,viewer,lock),next);
});

test('não substitui solicitação ainda não confirmada ao tentar iniciar outra',async()=>{
  const shared=memoryStorage(),a=memoryStorage(),b=memoryStorage(),lock=locks();
  const first=await prepareProvisionRetry(a,shared,storageKey,viewer,lock);
  assert.deepEqual(await prepareProvisionRetry(b,shared,storageKey,viewer,lock,true),{kind:'pending'});
  assert.deepEqual(await prepareProvisionRetry(b,shared,storageKey,viewer,lock),first);
});

test('resposta antiga não apaga chave nova e falhas de armazenamento impedem envio',async()=>{
  const shared=memoryStorage(),a=memoryStorage(),b=memoryStorage(),lock=locks();
  const first=await prepareProvisionRetry(a,shared,storageKey,viewer,lock);
  await finishProvisionRetry(a,shared,storageKey,viewer,lock,first.key,'accepted');
  const next=await prepareProvisionRetry(b,shared,storageKey,viewer,lock,true);
  assert.equal(await finishProvisionRetry(a,shared,storageKey,viewer,lock,first.key,'accepted'),false);
  assert.deepEqual(await prepareProvisionRetry(b,shared,storageKey,viewer,lock),next);
  await assert.rejects(prepareProvisionRetry(memoryStorage(),memoryStorage(),storageKey,viewer,null));
  const volatile={getItem(){return null;},setItem(){},removeItem(){}};
  await assert.rejects(prepareProvisionRetry(volatile,volatile,storageKey,viewer,lock));
});
