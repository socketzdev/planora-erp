import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac,randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { tenantList } from '../../dist/auth/tenant-context.js';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const urls=[process.env.TEST_DATABASE_URL,process.env.TEST_MIGRATION_DATABASE_URL];
for (const [i,user] of ['planora_runtime','planora_migration'].entries()) {
  const url=new URL(urls[i] || '');
  if (!['postgres:','postgresql:'].includes(url.protocol) || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/planora_test' || url.username!==user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
if (new Set(urls.map(value=>{const url=new URL(value);return `${url.hostname}:${url.port || '5432'}${url.pathname}`;})).size!==1) throw new Error('Papéis devem usar o mesmo banco de teste.');
function totp(uri) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',encoded=new URL(uri).searchParams.get('secret');let bits='';
  for (const character of encoded.toUpperCase().replace(/=+$/,'')) bits+=alphabet.indexOf(character).toString(2).padStart(5,'0');
  const key=Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2))),counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac('sha1',key).update(counter).digest(),offset=digest[digest.length-1]&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
function browser() {
  const cookies=new Map();
  return {cookieHeader:()=>[...cookies].map(([key,value])=>`${key}=${value}`).join('; '),async call(path,body,headers={}) {
    const response=await fetch(`http://127.0.0.1:19894${path}`,{method:body===undefined?'GET':'POST',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json',cookie:[...cookies].map(([key,value])=>`${key}=${value}`).join('; '),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for (const header of response.headers.getSetCookie()) {const pair=header.split(';')[0],i=pair.indexOf('=');if (!pair.slice(i+1) || /max-age=0(?:;|$)/i.test(header)) cookies.delete(pair.slice(0,i));else cookies.set(pair.slice(0,i),pair.slice(i+1));}
    return response;
  }};
}

test('contexto de tenant exige prova MFA para administrador, sem afetar usuário comum',async()=>{
  const runtime=new pg.Client({connectionString:urls[0]}),admin=new pg.Client({connectionString:urls[1]});await Promise.all([runtime.connect(),admin.connect()]);
  const administrator=randomUUID(),ordinary=randomUUID(),tenant=randomUUID(),company=randomUUID(),branch=randomUUID(),password='Teste-seguro-35917';
  const email=`tenant-admin-${administrator}@example.test`,ordinaryEmail=`tenant-user-${ordinary}@example.test`;
  const env={...process.env,PORT:'19894',DATABASE_URL:urls[0],BETTER_AUTH_URL:'http://127.0.0.1:19894',WEB_ORIGIN:'http://127.0.0.1:5173',BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters',PLATFORM_MFA_SECRET:'different-test-only-platform-secret-at-least-32-bytes'};
  delete env.SMTP_HOST;delete env.GOOGLE_CLIENT_ID;delete env.GOOGLE_CLIENT_SECRET;
  const first=browser(),second=browser();let child;
  try {
    await identityPool.query('DELETE FROM public."rateLimit"');
    for (const [id,address] of [[administrator,email],[ordinary,ordinaryEmail]]) {
      await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[id,'Pessoa de teste',address]);
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
    }
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[administrator]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[administrator,'platform_admin']);
    await admin.query("INSERT INTO public.tenant (id,name,status) VALUES ($1,'Empresa sintética','active')",[tenant]);
    await admin.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2),($1,$3)',[tenant,administrator,ordinary]);
    await admin.query("INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,'Empresa sintética')",[tenant,company]);
    await admin.query("INSERT INTO public.branch (tenant_id,company_id,id,name) VALUES ($1,$2,$3,'Unidade sintética')",[tenant,company,branch]);
    await admin.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3)',[tenant,administrator,company]);
    await admin.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4)',[tenant,administrator,company,branch]);
    child=spawn(process.execPath,['dist/main.js'],{env,stdio:'ignore'});
    for (let i=0;i<80;i++) {if (child.exitCode!==null) throw new Error('API não iniciou');try {if ((await fetch('http://127.0.0.1:19894/health')).ok) break;} catch {} await delay(100);}
    assert.equal((await first.call('/api/auth/sign-in/email',{email,password})).status,200);
    assert.equal((await second.call('/api/auth/sign-in/email',{email:ordinaryEmail,password})).status,200);
    assert.equal((await first.call('/api/tenant-contexts')).status,428);
    assert.equal((await second.call('/api/tenant-contexts')).status,200);
    const ordinarySession=(await (await second.call('/api/auth/get-session')).json()).session.id;
    const pool=new pg.Pool({connectionString:urls[0],max:1});let promoted=false;
    try {
      const instrumented={async query(...args) {
        const result=await pool.query(...args);
        if (!promoted && String(args[0]).includes('FROM public.platform_administrator') && args[1]?.[0]===ordinary) {
          promoted=true;await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)',[ordinary]);
          await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)',[ordinary,'platform_admin']);
        }
        return result;
      },connect:()=>pool.connect()};
      let status;const response={setHeader(){},writeHead(value){status=value;return this;},end(){}};
      const service={pool:instrumented,auth:{api:{getSession:async()=>({response:{user:{id:ordinary},session:{id:ordinarySession}},headers:{getSetCookie:()=>[]}})}}};
      await tenantList({headers:{cookie:'session=fixture'},url:'/api/tenant-contexts'},response,service);
      assert.equal(status,428);
      await admin.query('DELETE FROM public.platform_administrator WHERE user_id=$1',[ordinary]);
    } finally {await pool.end();}
    const setup=await (await first.call('/api/auth/two-factor/enable',{password,method:'totp'})).json();
    assert.equal((await first.call('/api/auth/two-factor/verify-totp',{code:totp(setup.totpURI)})).status,200);
    assert.equal((await first.call(`/api/tenant-contexts/${tenant}`)).status,428);
    assert.equal((await first.call(`/api/tenant-contexts/${tenant}/companies/${company}/branches`)).status,428);
    const verified=await first.call('/api/platform/verify-mfa',{code:totp(setup.totpURI)});assert.equal(verified.status,200);
    assert.ok(verified.headers.getSetCookie().some(value=>value.startsWith('planora_platform_mfa_v2=') && /Path=\/api(?:;|$)/i.test(value)));
    assert.ok(verified.headers.getSetCookie().some(value=>value.startsWith('planora_platform_mfa=;') && /Path=\/api\/platform(?:;|$)/i.test(value) && /Max-Age=0/i.test(value)));
    assert.equal((await first.call('/api/tenant-contexts')).status,200);
    assert.equal((await first.call(`/api/tenant-contexts/${tenant}`)).status,200);
    assert.equal((await first.call(`/api/tenant-contexts/${tenant}/companies/${company}/branches`)).status,200);
    assert.equal((await first.call('/api/tenant-contexts',undefined,{cookie:first.cookieHeader()+'; planora_platform_mfa_v2=invalida'})).status,428);
    await runtime.query('BEGIN');
    try {
      const adminSessionId=(await identityPool.query('SELECT id FROM public.session WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 1',[administrator])).rows[0]?.id;
      assert.ok(adminSessionId);
      assert.equal((await runtime.query('SELECT public.planora_lock_identity_session($1,$2) AS valid',[administrator,adminSessionId])).rows[0].valid,true);
      await admin.query('BEGIN');
      try {await admin.query("SET LOCAL lock_timeout='250ms'");await assert.rejects(admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[administrator]),error=>error.code==='55P03');}
      finally {await admin.query('ROLLBACK');}
    } finally {await runtime.query('ROLLBACK');}
    let writer;
    await admin.query('BEGIN');await runtime.query('BEGIN');
    try {
      await admin.query("SET LOCAL statement_timeout='5s'");
      await runtime.query("SET LOCAL statement_timeout='5s'");
      const adminPid=(await admin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      writer=await identityPool.connect();
      await writer.query('BEGIN');
      await writer.query("SET LOCAL statement_timeout='5s'");
      const writerPid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await admin.query('SELECT user_id FROM public.platform_administrator WHERE user_id=$1 FOR UPDATE',[administrator]);
      const deleting=writer.query('DELETE FROM public."user" WHERE id=$1',[administrator]).then(()=>null,error=>error);
      let waiting=false;
      for (let attempt=0;attempt<100;attempt++) {
        waiting=(await admin.query('SELECT $1=ANY(pg_blocking_pids($2)) AS waiting',[adminPid,writerPid])).rows[0].waiting;
        if (waiting) break;
        await delay(20);
      }
      assert.equal(waiting,true,'A exclusão deve esperar pelo administrador antes de testar o conflito.');
      await assert.rejects(admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[administrator]),error=>error.code==='55P03');
      await admin.query('ROLLBACK');
      assert.equal(await deleting,null);
    } finally {await admin.query('ROLLBACK').catch(()=>{});await runtime.query('ROLLBACK').catch(()=>{});if(writer){await writer.query('ROLLBACK').catch(()=>{});writer.release();}}
    await admin.query('UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1',[administrator]);
    assert.equal((await first.call('/api/tenant-contexts')).status,403);
    assert.equal((await second.call('/api/tenant-contexts')).status,200);
  } finally {
    child?.kill();
    await admin.query('DELETE FROM public.tenant WHERE id=$1',[tenant]).catch(()=>{});
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])',[[administrator,ordinary]]).catch(()=>{});
    await admin.query('DELETE FROM public.platform_access_audit WHERE subject_user_id=ANY($1::text[])',[[administrator,ordinary]]).catch(()=>{});
    await Promise.all([runtime.end(),admin.end()]);
  }
});
