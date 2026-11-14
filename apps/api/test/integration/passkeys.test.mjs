import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {hashPassword} from 'better-auth/crypto';

const runtimeUrl=new URL(process.env.TEST_DATABASE_URL??'');
const identityUrl=new URL(process.env.TEST_IDENTITY_DATABASE_URL??'');
if(!['127.0.0.1','localhost','[::1]'].includes(runtimeUrl.hostname)
 ||runtimeUrl.pathname!=='/planora_test'||runtimeUrl.username!=='planora_runtime'
 ||identityUrl.pathname!==runtimeUrl.pathname||identityUrl.username!=='planora_identity'
 ||identityUrl.hostname!==runtimeUrl.hostname)
 throw Error('PASSKEY_TEST_DATABASE_NOT_ISOLATED');

test('passkeys require session-bound password step-up; public authentication is not enrolled by a webhook',async()=>{
 const identity=new pg.Pool({connectionString:identityUrl.toString(),max:2});
 const runtime=new pg.Pool({connectionString:runtimeUrl.toString(),max:2});
 const id=randomUUID(),email='passkey-'+id+'@example.test',password='Verified-Password-81923';
 const env={...process.env,PORT:'19900',DATABASE_URL:runtimeUrl.toString(),IDENTITY_DATABASE_URL:identityUrl.toString(),
  BETTER_AUTH_URL:'http://127.0.0.1:19900',WEB_ORIGIN:'http://127.0.0.1:5173',
  BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters',PLANORA_PASSKEY_ENABLED:'true'};
 delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
 let child;
 const call=(path,body,cookie,origin=env.WEB_ORIGIN)=>fetch('http://127.0.0.1:19900'+path,{
  method:body===undefined?'GET':'POST',
  headers:{origin,...(body===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
 });
 try{
  await identity.query('DELETE FROM public."rateLimit"');
  await identity.query('DELETE FROM public.planora_passkey_stepup_throttle');
  await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[id,'Passkey User',email]);
  await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
  child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
  let ready=false;
  for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('API did not start');try{if((await call('/health')).ok){ready=true;break;}}catch{}await delay(100);}
  assert.equal(ready,true);
  const caps=await (await call('/api/auth/capabilities')).json();
  assert.equal(caps.passkeys,true);
  assert.equal((await call('/api/passkeys/authorize',{password})).status,401);
  const login=await call('/api/auth/sign-in/email',{email,password});
  assert.equal(login.status,200,await login.clone().text());
  const cookie=login.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
  assert.equal((await call('/api/passkeys/authorize',{password},cookie,'https://attacker.test')).status,403);
  assert.equal((await call('/api/passkeys/authorize',{password:'wrong'},cookie)).status,403);
  assert.equal((await call('/api/auth/passkey/generate-register-options',undefined,cookie)).status,403);
  assert.equal((await call('/api/auth/passkey/delete-passkey',{id:'unknown'},cookie)).status,403);
  const stepup=await call('/api/passkeys/authorize',{password},cookie);
  assert.equal(stepup.status,200,await stepup.clone().text());
  const signed=stepup.headers.get('set-cookie');
  assert.match(signed??'',/HttpOnly/i);
  assert.match(signed??'',/SameSite=Strict/i);
  assert.match(signed??'',/Max-Age=300/i);
  const proofCookie=signed.split(';')[0];
  const combined=cookie+'; '+proofCookie;
  const options=await call('/api/auth/passkey/generate-register-options',undefined,combined);
  assert.equal(options.status,200,await options.clone().text());
  const data=await options.json();
  assert.ok(typeof data.challenge==='string' && data.challenge.length>16);
  const tampered=cookie+'; '+proofCookie.slice(0,-1)+(proofCookie.endsWith('A')?'B':'A');
  assert.equal((await call('/api/auth/passkey/generate-register-options',undefined,tampered)).status,403);
  await assert.rejects(runtime.query('SELECT * FROM public.passkey'),e=>e.code==='42501');
  assert.equal((await identity.query('SELECT count(*)::int AS n FROM public.passkey')).rows[0].n,0);
 }finally{
  child?.kill();
  await identity.query('DELETE FROM public."user" WHERE id=$1',[id]).catch(()=>{});
  await identity.query('DELETE FROM public.planora_passkey_stepup_throttle').catch(()=>{});
  await identity.query('DELETE FROM public."rateLimit"').catch(()=>{});
  await Promise.all([identity.end(),runtime.end()]);
 }
});
