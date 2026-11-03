import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareCompanyAttempt, findCompanyAttempt, finishCompanyAttempt } from '../src/company-attempt.mjs';

const locks={calls:0,tail:Promise.resolve(),request(_name,callback) { this.calls++; const task=this.tail.then(callback); this.tail=task.then(()=>{},()=>{}); return task; }};
function memoryStorage() {
  const values = new Map();
  return { get length() {return values.size;}, key:index => [...values.keys()][index] ?? null, getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value), removeItem:key => values.delete(key) };
}
const scope='planora.company.create.attempt';
const keyA=`${scope}:actor:operator-a`;

test('a referência sobrevive sem armazenar os dados cadastrais', async () => {
  const shared=memoryStorage(), tab=memoryStorage(), reopened=memoryStorage();
  const payload=JSON.stringify({name:'Empresa fictícia',email:'fake@example.test',document:''});
  const first=await prepareCompanyAttempt(shared,keyA,payload,'operator-a',locks,tab);
  assert.equal(first.kind,'ready');
  assert.equal(shared.getItem(keyA).includes('Empresa fictícia'),false);
  assert.equal(shared.getItem(keyA).includes('fake@example.test'),false);
  assert.deepEqual(await prepareCompanyAttempt(shared,keyA,payload,'operator-a',locks,reopened),first);
});

test('dados diferentes não substituem tentativa pendente e outros operadores não ficam bloqueados', async () => {
  const shared=memoryStorage(), tabA=memoryStorage(), tabB=memoryStorage();
  const first=await prepareCompanyAttempt(shared,keyA,'primeira','operator-a',locks,tabA);
  assert.deepEqual(await prepareCompanyAttempt(shared,keyA,'segunda','operator-a',locks,tabA),{kind:'mismatch'});
  const second=await prepareCompanyAttempt(shared,`${scope}:actor:operator-b`,'segunda','operator-b',locks,tabB);
  assert.equal(second.kind,'ready'); assert.notEqual(second.key,first.key);
  assert.equal(findCompanyAttempt(tabA,shared,keyA,'operator-a').key,first.key);
});

test('abas com a mesma requisição recuperam a mesma chave mesmo após resposta perdida ou fechamento', async () => {
  const shared=memoryStorage(), tabA=memoryStorage(), tabB=memoryStorage(), reopened=memoryStorage();
  const before=locks.calls;
  const [first,second]=await Promise.all([
    prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,tabA),
    prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,tabB),
  ]);
  assert.deepEqual(first,second);
  assert.equal(await finishCompanyAttempt(tabA,shared,keyA,{key:first.key,viewerId:'operator-a'},true,locks),true);
  assert.equal(findCompanyAttempt(tabB,shared,keyA,'operator-a').key,first.key);
  assert.deepEqual(await prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,reopened),{kind:'completed',key:first.key});
  assert.ok(locks.calls-before>=4);
});

test('um cadastro anterior igual exige decisão explícita antes de criar outro', async () => {
  const shared=memoryStorage(), firstTab=memoryStorage(), newTab=memoryStorage();
  const first=await prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,firstTab);
  await finishCompanyAttempt(firstTab,shared,keyA,{key:first.key,viewerId:'operator-a'},true,locks);
  assert.deepEqual(await prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,newTab),{kind:'completed',key:first.key});
  const second=await prepareCompanyAttempt(shared,keyA,'iguais','operator-a',locks,newTab,true);
  assert.equal(second.kind,'ready'); assert.notEqual(second.key,first.key);
});

test('limita comprovantes antigos por operador', async () => {
  const shared=memoryStorage(), tab=memoryStorage();
  for (let i=0;i<105;i++) {
    const attempt=await prepareCompanyAttempt(shared,keyA,`dados ${i}`,'operator-a',locks,tab);
    await finishCompanyAttempt(tab,shared,keyA,{key:attempt.key,viewerId:'operator-a'},true,locks);
  }
  assert.equal(shared.length,100);
});

test('o limite também soma edições de empresas diferentes', async () => {
  const shared=memoryStorage(), tab=memoryStorage();
  for (let i=0;i<105;i++) {
    const storageKey=`planora.company.update.tenant.company-${i}:actor:operator-a`;
    const attempt=await prepareCompanyAttempt(shared,storageKey,`dados ${i}`,'operator-a',locks,tab);
    await finishCompanyAttempt(tab,shared,storageKey,{key:attempt.key,viewerId:'operator-a'},true,locks);
  }
  assert.equal(shared.length,100);
});

test('resposta atrasada e referência legada não apagam tentativa mais recente', async () => {
  const shared=memoryStorage(), oldTab=memoryStorage(), newTab=memoryStorage();
  const first=await prepareCompanyAttempt(shared,keyA,'primeira','operator-a',locks,oldTab);
  const legacy=oldTab.getItem(keyA); oldTab.removeItem(keyA); oldTab.setItem(scope,legacy);
  await finishCompanyAttempt(newTab,shared,keyA,{key:first.key,viewerId:'operator-a'},true,locks);
  const next=await prepareCompanyAttempt(shared,keyA,'segunda','operator-a',locks,newTab);
  assert.equal(findCompanyAttempt(oldTab,shared,keyA,'operator-a').key,first.key);
  await finishCompanyAttempt(oldTab,shared,keyA,{key:first.key,viewerId:'operator-a'},true,locks);
  assert.equal(findCompanyAttempt(newTab,shared,keyA,'operator-a').key,next.key);
});

test('cancelamento permite uma nova chave, falhas de armazenamento ou bloqueio impedem envio', async () => {
  const shared=memoryStorage(), tab=memoryStorage();
  const first=await prepareCompanyAttempt(shared,keyA,'dados','operator-a',locks,tab);
  assert.equal(await finishCompanyAttempt(tab,shared,keyA,{key:first.key,viewerId:'operator-a'},false,locks),true);
  const second=await prepareCompanyAttempt(shared,keyA,'dados','operator-a',locks,tab);
  assert.notEqual(first.key,second.key);
  await assert.rejects(prepareCompanyAttempt(shared,keyA,'dados','operator-a',null,tab));
  const inaccessible={getItem(){throw Error('indisponível');},setItem(){throw Error('indisponível');},removeItem(){}};
  await assert.rejects(prepareCompanyAttempt(inaccessible,keyA,'{}','operator-a',locks,tab));
  const volatile={getItem(){return null;},setItem(){},removeItem(){}};
  await assert.rejects(prepareCompanyAttempt(volatile,keyA,'{}','operator-a',locks,volatile));
});
