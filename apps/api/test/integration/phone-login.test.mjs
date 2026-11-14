import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const runtimeUrl=new URL(process.env.TEST_DATABASE_URL ?? '');
const identityUrl=new URL(process.env.TEST_IDENTITY_DATABASE_URL ?? '');
if (!['127.0.0.1','localhost','[::1]'].includes(runtimeUrl.hostname)
  || runtimeUrl.pathname!=='/planora_test'||runtimeUrl.username!=='planora_runtime'
  || identityUrl.hostname!==runtimeUrl.hostname||identityUrl.pathname!==runtimeUrl.pathname
  || identityUrl.username!=='planora_identity') throw Error('PHONE_LOGIN_TEST_DATABASE_NOT_ISOLATED');

test('verified phone signs in through Better Auth; unknown and unverified numbers cannot authenticate',async()=>{
  const identity=new pg.Pool({connectionString:identityUrl.toString(),max:2});
  const runtime=new pg.Pool({connectionString:runtimeUrl.toString(),max:2});
  const id=randomUUID(),otherId=randomUUID(),phone='+5516999999999',otherPhone='+5516888888888';
  const email=`phone-${id}@example.test`,otherEmail=`phone-${otherId}@example.test`,password='Senha-de-teste-92736';
  const env={...process.env,PORT:'19898',DATABASE_URL:runtimeUrl.toString(),IDENTITY_DATABASE_URL:identityUrl.toString(),BETTER_AUTH_URL:'http://127.0.0.1:19898',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters'};
  delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
  let child;
  const call=(path,body,origin='http://127.0.0.1:5173')=>fetch('http://127.0.0.1:19898'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  try{
    // Previous integration cases exercise shared Better Auth throttling with the same CI IP.
    await identity.query('DELETE FROM public."rateLimit"');
    const hash=await hashPassword(password);
    await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified","phoneNumber","phoneNumberVerified") VALUES($1,$2,$3,true,$4,true)',[id,'Phone User',email,phone]);
    await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,hash]);
    await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified","phoneNumber","phoneNumberVerified") VALUES($1,$2,$3,true,$4,false)',[otherId,'Unverified User',otherEmail,otherPhone]);
    await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',[randomUUID(),otherId,'credential',otherId,hash]);
    await assert.rejects(identity.query('UPDATE public."user" SET "phoneNumber"=$1 WHERE id=$2',[phone,otherId]),e=>e.code==='23505');
    await assert.rejects(identity.query('UPDATE public."user" SET "phoneNumber"=$1 WHERE id=$2',['123456',otherId]),e=>e.code==='23514');
    await assert.rejects(runtime.query('UPDATE public."user" SET "phoneNumber"=$1 WHERE id=$2',[phone,id]),e=>e.code==='42501');
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    let ready=false;for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('API exited');try{if((await call('/health')).ok){ready=true;break;}}catch{}await delay(100);}
    assert.ok(ready);
    const wrong=await call('/api/auth/sign-in/phone',{phoneNumber:phone,password:'incorrect-password'});
    const absent=await call('/api/auth/sign-in/phone',{phoneNumber:'+5516777777777',password:'incorrect-password'});
    const unverified=await call('/api/auth/sign-in/phone',{phoneNumber:otherPhone,password});
    assert.equal(wrong.status,401);assert.equal(absent.status,401);assert.equal(unverified.status,401);
    assert.deepEqual(await wrong.json(),await absent.json());
    // Better Auth applies a separate IP burst limit to the delegated email sign-in.
    // The negative cases intentionally consume the budget, so reset only in this isolated fixture.
    await identity.query('DELETE FROM public."rateLimit"');
    const success=await call('/api/auth/sign-in/phone',{phoneNumber:'+55 (16) 99999-9999',password,rememberMe:false});
    assert.equal(success.status,200,await success.clone().text());
    const body=await success.json();assert.equal(body.user?.email,email);assert.equal(Object.hasOwn(body,'token'),false);
    const cookie=success.headers.get('set-cookie');assert.match(cookie??'',/HttpOnly/i);
    const session=await fetch('http://127.0.0.1:19898/api/auth/get-session',{headers:{cookie:cookie.split(';')[0]}});
    assert.equal((await session.json()).user.id,id);
    await identity.query('DELETE FROM public."rateLimit"');
    const legacy=await call('/api/auth/sign-in/email',{email,password});
    assert.equal(legacy.status,200,await legacy.clone().text());
    const hostile=await call('/api/auth/sign-in/phone',{phoneNumber:phone,password},'https://attacker.test');
    assert.notEqual(hostile.status,200);
  }finally{
    child?.kill();await identity.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[id,otherId]]).catch(()=>{});
    await identity.query('DELETE FROM public."rateLimit"').catch(()=>{});
    await Promise.all([identity.end(),runtime.end()]);
  }
});
