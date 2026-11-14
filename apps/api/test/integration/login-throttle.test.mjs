import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const runtimeUrl=new URL(process.env.TEST_DATABASE_URL || ''), adminUrl=new URL(process.env.TEST_MIGRATION_DATABASE_URL || '');
for (const [url,user] of [[runtimeUrl,'planora_runtime'],[adminUrl,'planora_migration']]) {
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/planora_test' || url.username!==user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
if (runtimeUrl.hostname!==adminUrl.hostname || (runtimeUrl.port || '5432')!==(adminUrl.port || '5432')) throw new Error('Papéis devem usar o mesmo banco de teste.');

test('login limita tentativas distribuídas por conta sem revelar existência',async()=>{
  const runtime=new pg.Client({connectionString:runtimeUrl.toString()}),admin=new pg.Client({connectionString:adminUrl.toString()});
  await Promise.all([runtime.connect(),admin.connect()]);
  const id=randomUUID(), longId=randomUUID(), email=`limite-${id}@example.test`, unknown=`ausente-${id}@example.test`, password='Teste-seguro-35917';
  const longEmail=`${longId.replaceAll('-','')}${'a'.repeat(210)}@example.test`;
  assert.equal(longEmail.length,255);
  const secret='test-only-secret-at-least-thirty-two-characters';
  const digest=value=>createHmac('sha256',secret).update(`planora.login.account\0${value.toLowerCase()}`).digest('hex');
  const keys=[digest(email),digest(unknown),digest(longEmail)];
  const env={...process.env,PORT:'19892',DATABASE_URL:runtimeUrl.toString(),BETTER_AUTH_URL:'http://127.0.0.1:19892',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:secret,PLANORA_TRUSTED_PROXY_IP:'127.0.0.1'};
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  let child;
  const call=(address,ip,extra={},givenPassword='Senha-incorreta-123',path='/api/auth/sign-in/email')=>fetch(`http://127.0.0.1:19892${path}`,{method:'POST',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json','x-planora-client-ip':ip,...extra},body:JSON.stringify({email:address,password:givenPassword})});
  try {
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[id,'Pessoa de teste',email]);
    await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[longId,'Pessoa de teste',longEmail]);
    await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),longId,'credential',longId,await hashPassword(password)]);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) {if (child.exitCode!==null) throw new Error('API não iniciou');try {const response=await fetch('http://127.0.0.1:19892/health');if(response.ok) break;} catch {} await delay(100);}
    const [known,missing]=await Promise.all([call(email,'203.0.113.1'),call(unknown,'198.51.100.1')]);
    assert.equal(known.status,401); assert.equal(missing.status,401); assert.deepEqual(await known.json(),await missing.json());
    const distributed=await Promise.all(Array.from({length:11},(_,i)=>call(i%2 ? email.toUpperCase() : email,`203.0.113.${i+2}`)));
    assert.equal(distributed.filter(response=>response.status===401).length,9);
    assert.equal(distributed.filter(response=>response.status===429).length,2);
    const unknownResults=[];
    for (let i=0;i<10;i++) unknownResults.push(await call(unknown,`198.51.100.${i+2}`));
    assert.equal(unknownResults.filter(response=>response.status===401).length,9);
    const blocked=unknownResults.find(response=>response.status===429); assert.ok(blocked);
    const knownBlocked=distributed.find(response=>response.status===429);
    assert.deepEqual(await knownBlocked.json(),await blocked.json());
    assert.ok(Number(blocked.headers.get('retry-after'))>=1);
    assert.equal((await call(email,'203.0.113.90',{},password)).status,429);
    for (const path of ['/api/auth/sign-in/%65mail','/api/auth/sign-in/email/']) {
      assert.notEqual((await call(email,'203.0.113.91',{},password,path)).status,200);
    }
    const longAttempts=await Promise.all(Array.from({length:11},(_,i)=>call(longEmail,`192.0.2.${i+30}`)));
    assert.equal(longAttempts.filter(response=>response.status===401).length,10);
    assert.equal(longAttempts.filter(response=>response.status===429).length,1);
    assert.equal((await call(longEmail,'192.0.2.50',{},password)).status,429);
    assert.equal((await call(email,'192.0.2.11',{'content-type':'application/x-www-form-urlencoded'},password)).status,415);
    await assert.rejects(runtime.query('SELECT * FROM public.auth_login_attempt_limit'),error=>error.code==='42501');
    const stored=await admin.query('SELECT subject_key,attempts FROM public.auth_login_attempt_limit WHERE subject_key=ANY($1::text[])',[keys]);
    assert.equal(stored.rowCount,3); assert.equal(JSON.stringify(stored.rows).includes(email),false); assert.equal(JSON.stringify(stored.rows).includes(password),false);
    await admin.query("UPDATE public.auth_login_attempt_limit SET window_started_at=clock_timestamp()-interval '16 minutes' WHERE subject_key=$1",[keys[0]]);
    assert.equal((await call(email,'203.0.113.99')).status,401);
    await admin.query("UPDATE public.auth_login_attempt_limit SET window_started_at=clock_timestamp()-interval '2 hours' WHERE subject_key=ANY($1::text[])",[keys]);
    const rival=new pg.Client({connectionString:runtimeUrl.toString()}); await rival.connect();
    try {
      await Promise.all([runtime.query("SET statement_timeout='2s'"),rival.query("SET statement_timeout='2s'")]);
      const renewed=await Promise.all([runtime.query('SELECT * FROM public.record_login_attempt($1)',[keys[0]]),rival.query('SELECT * FROM public.record_login_attempt($1)',[keys[1]])]);
      assert.ok(renewed.every(result=>result.rows[0].is_allowed));
    } finally {await rival.end();}
    try {
      await admin.query('REVOKE EXECUTE ON FUNCTION public.record_login_attempt(text) FROM planora_runtime');
      assert.equal((await call(`fresh-${id}@example.test`,'192.0.2.20')).status,503);
    } finally { await admin.query('GRANT EXECUTE ON FUNCTION public.record_login_attempt(text) TO planora_runtime'); }
  } finally {
    child?.kill();
    await admin.query('DELETE FROM public.auth_login_attempt_limit WHERE subject_key=ANY($1::text[])',[keys]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[id,longId]]).catch(()=>{});
    await Promise.all([runtime.end(),admin.end()]);
  }
});
