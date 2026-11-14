import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { createCompanyWriteProof } from '../../dist/platform/company-write-proof.js';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const urls=[process.env.TEST_DATABASE_URL,process.env.TEST_MIGRATION_DATABASE_URL,process.env.TEST_PLATFORM_CONTROL_DATABASE_URL];
for (const [i,user] of ['planora_runtime','planora_migration','planora_control'].entries()) {
  const url=new URL(urls[i] || '');
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/planora_test' || url.username!==user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
if (new Set(urls.map(value=>{const url=new URL(value);return `${url.hostname}:${url.port || '5432'}${url.pathname}`;})).size!==1) throw new Error('Papéis devem usar o mesmo banco de teste.');
function totp(uri) {
  const encoded=new URL(uri).searchParams.get('secret'); const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits='';
  for (const character of encoded.toUpperCase().replace(/=+$/,'')) bits+=alphabet.indexOf(character).toString(2).padStart(5,'0');
  const key=Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2))),counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000))); const digest=createHmac('sha1',key).update(counter).digest(),offset=digest[digest.length-1]&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
function browser(actor='') {
  const cookies=new Map();
  return {cookieHeader:()=>[...cookies].map(([key,value])=>`${key}=${value}`).join('; '),async call(path,body,headers={}) {
    const response=await fetch(`http://127.0.0.1:19893${path}`,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json',cookie:[...cookies].map(([key,value])=>`${key}=${value}`).join('; '),...(actor?{'x-planora-actor':actor}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for (const header of response.headers.getSetCookie()) {const pair=header.split(';')[0],i=pair.indexOf('=');if (!pair.slice(i+1) || /max-age=0(?:;|$)/i.test(header)) cookies.delete(pair.slice(0,i));else cookies.set(pair.slice(0,i),pair.slice(i+1));}
    return response;
  }};
}

test('superadmin encerra sessões próprias por ID com MFA e auditoria',async()=>{
  const runtime=new pg.Client({connectionString:urls[0]}),admin=new pg.Client({connectionString:urls[1]}),control=new pg.Client({connectionString:urls[2]});
  await Promise.all([runtime.connect(),admin.connect(),control.connect()]);
  const id=randomUUID(),otherId=randomUUID(),keyId=randomUUID(),key=randomBytes(32),email=`sessao-${id}@example.test`,otherEmail=`sessao-${otherId}@example.test`,password='Teste-seguro-35917';
  const env={...process.env,PORT:'19893',DATABASE_URL:urls[0],PLATFORM_CONTROL_DATABASE_URL:urls[2],PLATFORM_WRITE_KEY_ID:keyId,PLATFORM_WRITE_SECRET:key.toString('base64url'),BETTER_AUTH_URL:'http://127.0.0.1:19893',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters',PLATFORM_MFA_SECRET:'different-test-only-platform-secret-at-least-32-bytes'};
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const first=browser(id),second=browser(id),other=browser(otherId),anonymous=browser(); let child;
  try {
    await identityPool.query('DELETE FROM public."rateLimit"');
    await admin.query('INSERT INTO public.platform_write_key (id,secret) VALUES ($1,$2)',[keyId,key]);
    for (const [user,address] of [[id,email],[otherId,otherEmail]]) {
      await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[user,'Pessoa de teste',address]);
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),user,'credential',user,await hashPassword(password)]);
    }
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[id]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[id,'platform_admin']);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) {if (child.exitCode!==null) throw new Error('API não iniciou');try {if ((await fetch('http://127.0.0.1:19893/health')).ok) break;} catch {} await delay(100);}
    const unknownPath=`/api/platform/sessions/${randomUUID()}/revoke`;
    assert.equal((await anonymous.call(unknownPath,{})).status,401);
    assert.equal((await first.call('/api/auth/sign-in/email',{email,password})).status,200);
    const before=(await (await first.call('/api/auth/get-session')).json()).session.id;
    assert.equal((await first.call(`/api/platform/sessions/${before}/revoke`,{})).status,428);
    const setup=await (await first.call('/api/auth/two-factor/enable',{password,method:'totp'})).json();
    assert.equal((await first.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await first.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    const current=(await (await first.call('/api/auth/get-session')).json()).session.id;
    const nextLogin=await second.call('/api/auth/sign-in/email',{email,password}); assert.equal((await nextLogin.json()).twoFactorRedirect,true);
    assert.equal((await second.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    const target=(await (await second.call('/api/auth/get-session')).json()).session.id;
    assert.notEqual(current,target);
    assert.equal((await other.call('/api/auth/sign-in/email',{email:otherEmail,password})).status,200);
    const foreign=(await (await other.call('/api/auth/get-session')).json()).session.id;
    const path=`/api/platform/sessions/${target}/revoke`;
    assert.equal((await first.call(path,{}, {origin:'https://evil.example'})).status,403);
    assert.equal((await first.call(path,{}, {'x-planora-actor':otherId})).status,403);
    assert.equal((await first.call(`/api/platform/sessions/${foreign}/revoke`,{})).status,404);
    assert.equal((await (await other.call('/api/auth/get-session')).json()).user.id,otherId);
    const state=(await admin.query(`SELECT a.grant_id,u.mfa_generation,COALESCE((SELECT json_agg(json_build_array(r.id,r.policy_generation::text) ORDER BY r.id)::text FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id=ar.role_id WHERE ar.user_id=u.id),'[]') AS roles FROM public.platform_administrator a JOIN public."user" u ON u.id=a.user_id WHERE u.id=$1`,[id])).rows[0];
    const context={actor:id,session:current,grantId:state.grant_id,mfaGeneration:state.mfa_generation,roleState:state.roles};
    const payload=JSON.stringify({targetSessionId:target});
    const expired=createCompanyWriteProof(context,payload,randomUUID(),keyId,key.toString('base64url'),'platform.session.revoke',Date.now()-1000);
    await assert.rejects(control.query('SELECT public.platform_session_revoke($1,$2,$3)',[expired.assertion,expired.signature,payload]),error=>error.code==='42501');
    const valid=createCompanyWriteProof(context,payload,randomUUID(),keyId,key.toString('base64url'),'platform.session.revoke',Date.now()+60000);
    await assert.rejects(control.query('SELECT public.platform_session_revoke($1,$2,$3)',[valid.assertion,'0'.repeat(64),payload]),error=>error.code==='42501');
    await control.query('BEGIN');
    try {
      assert.equal((await control.query('SELECT public.platform_session_revoke($1,$2,$3) AS state',[valid.assertion,valid.signature,payload])).rows[0].state,'revoked_other');
      await admin.query('BEGIN');
      try {await admin.query("SET LOCAL lock_timeout='250ms'");await assert.rejects(admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[id]),error=>error.code==='55P03');}
      finally {await admin.query('ROLLBACK');}
    } finally {await control.query('ROLLBACK');}
    async function delayedAfter(change) {
      let finishBody;
      const delayed=new Promise((resolve,reject)=>{
        const req=request('http://127.0.0.1:19893'+path,{method:'POST',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json','transfer-encoding':'chunked',cookie:first.cookieHeader(),'x-planora-actor':id}},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});
        req.on('error',reject);req.write('{');finishBody=()=>req.end('}');
      });
      await delay(300);await change();finishBody();return delayed;
    }
    assert.equal(await delayedAfter(()=>admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[id])),403);
    assert.equal((await (await second.call('/api/auth/get-session')).json()).session.id,target);
    await admin.query('UPDATE public.platform_administrator SET enabled=true WHERE user_id=$1',[id]);
    assert.equal((await first.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    assert.equal(await delayedAfter(()=>admin.query('UPDATE public."user" SET "twoFactorEnabled"=false WHERE id=$1',[id])),428);
    assert.equal((await (await second.call('/api/auth/get-session')).json()).session.id,target);
    await admin.query('UPDATE public."user" SET "twoFactorEnabled"=true WHERE id=$1',[id]);
    assert.equal((await first.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)})).status,200);
    const competing=await Promise.all([first.call(path,{}),first.call(path,{})]);
    assert.ok(competing.every(response=>[200,404,409].includes(response.status)));
    assert.ok(competing.filter(response=>response.status===200).length<=1);
    const revoked=competing.find(response=>response.status===200) ?? await first.call(path,{});
    assert.equal(revoked.status,200); assert.deepEqual(await revoked.json(),{current:false});
    assert.equal(await (await second.call('/api/auth/get-session')).json(),null);
    assert.equal((await first.call(path,{})).status,404);
    await assert.rejects(runtime.query('SELECT * FROM public.platform_session_audit'),error=>error.code==='42501');
    const event=await admin.query('SELECT actor_user_id,executor_session_id,target_session_id FROM public.platform_session_audit WHERE actor_user_id=$1',[id]);
    assert.deepEqual(event.rows,[{actor_user_id:id,executor_session_id:current,target_session_id:target}]);
    const endCurrent=await first.call(`/api/platform/sessions/${current}/revoke`,{});
    assert.equal(endCurrent.status,200); assert.deepEqual(await endCurrent.json(),{current:true});
    assert.equal(await (await first.call('/api/auth/get-session')).json(),null);
    assert.equal((await admin.query('SELECT count(*)::integer AS n FROM public.platform_session_audit WHERE actor_user_id=$1',[id])).rows[0].n,2);
  } finally {
    child?.kill();
    await admin.query('DELETE FROM public.platform_session_audit WHERE actor_user_id=$1',[id]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[id,otherId]]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_access_audit WHERE subject_user_id=$1',[id]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_nonce WHERE key_id=$1',[keyId]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_write_key WHERE id=$1',[keyId]).catch(()=>{});
    await Promise.all([runtime.end(),admin.end(),control.end()]);
  }
});
