import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const runtimeUrl=new URL(process.env.TEST_DATABASE_URL??'');
const identityUrl=new URL(process.env.TEST_IDENTITY_DATABASE_URL??'');
if(!['localhost','127.0.0.1','[::1]'].includes(runtimeUrl.hostname)
 ||runtimeUrl.pathname!=='/planora_test'||runtimeUrl.username!=='planora_runtime'
 ||identityUrl.pathname!=='/planora_test'||identityUrl.username!=='planora_identity'
 ||runtimeUrl.hostname!==identityUrl.hostname)
 throw Error('WHATSAPP_TEST_MUST_USE_ISOLATED_POSTGRES');

test('signed inbound WhatsApp proof is bound to phone, account and initiating browser session',async()=>{
  const id=randomUUID(),email='wa-'+id+'@example.test',password='Safe-Account-8271624',phone='+5516999999999';
  const config={
    PLANORA_WA_BUSINESS_PHONE:'+5516888888888',
    PLANORA_WA_PHONE_NUMBER_ID:'123456789012345',
    PLANORA_WA_APP_SECRET:'meta-signature-secret-for-test-environment',
    PLANORA_WA_VERIFY_TOKEN:'meta-subscription-secret-for-test-environment',
    PLANORA_WA_CHALLENGE_KEY:'independent-hmac-signing-secret-for-test',
  };
  const env={...process.env,...config,PORT:'19899',DATABASE_URL:runtimeUrl.toString(),IDENTITY_DATABASE_URL:identityUrl.toString(),
    BETTER_AUTH_URL:'http://127.0.0.1:19899',WEB_ORIGIN:'http://127.0.0.1:5173',
    BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters'};
  delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
  const identity=new pg.Pool({connectionString:identityUrl.toString(),max:3});
  const runtime=new pg.Pool({connectionString:runtimeUrl.toString(),max:2});
  const origin=env.WEB_ORIGIN;
  const call=(path,data,cookie,method,reqOrigin=origin,headers={})=>fetch('http://127.0.0.1:19899'+path,{
    method:method??(data===undefined?'GET':'POST'),
    headers:{origin:reqOrigin,...(data===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{}),...headers},
    ...(data===undefined?{}:{body:JSON.stringify(data)}),
  });
  let child;
  try {
    await identity.query('DELETE FROM public."rateLimit"');
    await identity.query('DELETE FROM public.planora_phone_proof_throttle');
    await identity.query('INSERT INTO public."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[id,'WhatsApp Test',email]);
    await identity.query('INSERT INTO public.account(id,"accountId","providerId","userId",password,"updatedAt") VALUES($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    let available=false;
    for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error('API did not start');try{available=(await call('/health')).ok;if(available)break;}catch{}await delay(100);}
    assert.equal(available,true);
    assert.equal((await call('/api/phone-verification/status')).status,401);
    const callback=await call('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token='+encodeURIComponent(config.PLANORA_WA_VERIFY_TOKEN)+'&hub.challenge=meta.challenge.123');
    assert.equal(callback.status,200);
    assert.equal(await callback.text(),'meta.challenge.123');
    assert.equal((await call('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=attacker&hub.challenge=foo')).status,403);
    const login=await call('/api/auth/sign-in/email',{email,password});assert.equal(login.status,200,await login.clone().text());
    const cookie=login.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
    let status=await call('/api/phone-verification/status',undefined,cookie);
    assert.equal(status.status,200);
    assert.deepEqual(await status.json(),{enabled:true,phone:null,pending:null});
    const blocked=await call('/api/phone-verification/start',{phone,password},cookie,'POST','https://attacker.invalid');
    assert.equal(blocked.status,403);
    const wrong=await call('/api/phone-verification/start',{phone,password:'bad-password'},cookie);
    assert.equal(wrong.status,403);
    const started=await call('/api/phone-verification/start',{phone,password},cookie);
    assert.equal(started.status,200,await started.clone().text());
    const attempt=await started.json();
    assert.equal(attempt.phone,phone);
    const link=new URL(attempt.url);
    assert.equal(link.hostname,'wa.me');
    assert.equal(link.pathname,'/5516888888888');
    const text=link.searchParams.get('text')??'';
    const challenge=text.replace(/^PLANORA VERIFICAR /,'');
    assert.match(challenge,/^[A-Za-z0-9_-]{32}$/);
    assert.equal(Buffer.from(challenge,'base64url').length,24);
    status=await call('/api/phone-verification/status',undefined,cookie);
    assert.equal((await status.json()).pending.confirmed,false);
    assert.equal((await identity.query('SELECT "phoneNumberVerified" FROM public."user" WHERE id=$1',[id])).rows[0].phoneNumberVerified,false);
    await assert.rejects(runtime.query('SELECT * FROM public.planora_phone_verification'),e=>e.code==='42501');
    const finishBefore=await call('/api/phone-verification/finish',{id:attempt.id},cookie);
    assert.equal(finishBefore.status,409);
    const makeWebhook=(sender,challengeText,numberId=config.PLANORA_WA_PHONE_NUMBER_ID,messageId='wamid.HBgLMTY1MDM4Nzk0MzkVAgARGBI0ODVEREUwQzEzQkVBRjQ1RUUA=')=>Buffer.from(JSON.stringify({
      object:'whatsapp_business_account',
      entry:[{id:'1111',changes:[{field:'messages',value:{messaging_product:'whatsapp',
        metadata:{phone_number_id:numberId},
        messages:[{from:sender,id:messageId,timestamp:'1794640000',type:'text',text:{body:challengeText}}]}}]}]
    }));
    const send=async raw=>{
      const signature='sha256='+createHmac('sha256',config.PLANORA_WA_APP_SECRET).update(raw).digest('hex');
      return fetch('http://127.0.0.1:19899/api/whatsapp/webhook',{
        method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':signature},body:raw,
      });
    };
    const validWebhook=makeWebhook(phone.slice(1),text);
    const invalidSig=await fetch('http://127.0.0.1:19899/api/whatsapp/webhook',{method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':'sha256='+('0'.repeat(64))},body:validWebhook});
    assert.equal(invalidSig.status,403);
    assert.equal((await send(makeWebhook('5516777777777',text))).status,200);
    assert.equal((await send(makeWebhook(phone.slice(1),text,'9999999999999'))).status,200);
    status=await call('/api/phone-verification/status',undefined,cookie);
    assert.equal((await status.json()).pending.confirmed,false);
    assert.equal((await send(validWebhook)).status,200);
    assert.equal((await send(validWebhook)).status,200,'replay remains idempotent');
    status=await call('/api/phone-verification/status',undefined,cookie);
    assert.equal((await status.json()).pending.confirmed,true);
    assert.equal((await identity.query('SELECT "phoneNumberVerified" FROM public."user" WHERE id=$1',[id])).rows[0].phoneNumberVerified,false,'webhook itself never creates a verified identity');
    const secondLogin=await call('/api/auth/sign-in/email',{email,password});
    assert.equal(secondLogin.status,200,await secondLogin.clone().text());
    const otherCookie=secondLogin.headers.get('set-cookie')?.split(';')[0];assert.ok(otherCookie);
    status=await call('/api/phone-verification/status',undefined,otherCookie);
    assert.equal((await status.json()).pending,null,'challenge is session bound');
    assert.equal((await call('/api/phone-verification/finish',{id:attempt.id},otherCookie)).status,409);
    assert.equal((await call('/api/phone-verification/finish',{id:attempt.id},cookie)).status,200);
    assert.equal((await identity.query('SELECT "phoneNumberVerified" FROM public."user" WHERE id=$1',[id])).rows[0].phoneNumberVerified,true);
    assert.equal((await call('/api/phone-verification/finish',{id:attempt.id},cookie)).status,409,'proof is single-use');
    const stored=await identity.query('SELECT message_hash FROM public.planora_phone_webhook_dedup');
    assert.ok(stored.rows.length>=1);
    assert.ok(stored.rows.every(x=>!x.message_hash.includes('wamid.')));
    assert.equal((await call('/api/auth/sign-in/phone',{phoneNumber:phone,password})).status,200);
    assert.equal((await call('/api/phone-verification/start',{phone,password},cookie)).status,409,'verified phone cannot be silently replaced');
  } finally {
    child?.kill();
    await identity.query('DELETE FROM public."user" WHERE id=$1',[id]).catch(()=>{});
    await identity.query('DELETE FROM public."rateLimit"').catch(()=>{});
    await identity.query('DELETE FROM public.planora_phone_proof_throttle').catch(()=>{});
    await identity.query('DELETE FROM public.planora_phone_webhook_dedup').catch(()=>{});
    await Promise.all([identity.end(),runtime.end()]);
  }
});
