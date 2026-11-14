import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('TEST_DATABASE_URL é obrigatória.');
const parsed = new URL(databaseUrl);
if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1','localhost','[::1]'].includes(parsed.hostname) || parsed.username !== 'planora_runtime' || parsed.search || parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');

test('login real, bloqueio de cadastro público e revogação de sessão', async () => {
  const client = new pg.Client({connectionString: databaseUrl});
  const id = randomUUID(); const email = `teste-${id}@example.test`; const password = 'Teste-seguro-35917';
  await client.connect();
  const access = await client.query("SELECT has_table_privilege(current_user, 'public.platform_administrator', 'SELECT') AS can_read, has_table_privilege(current_user, 'public.platform_administrator', 'INSERT') AS can_insert, has_table_privilege(current_user, 'public.platform_administrator', 'UPDATE') AS can_update, has_table_privilege(current_user, 'public.platform_administrator', 'DELETE') AS can_delete, has_table_privilege(current_user, 'public.platform_administrator', 'TRUNCATE') AS can_truncate, has_table_privilege(current_user, 'public.platform_administrator', 'SELECT WITH GRANT OPTION') AS can_grant, has_column_privilege(current_user, 'public.platform_administrator', 'enabled', 'UPDATE') AS can_update_column");
  assert.deepEqual(access.rows[0], {can_read: true, can_insert: false, can_update: false, can_delete: false, can_truncate: false, can_grant: false, can_update_column: false});
  await identityPool.query('DELETE FROM public."rateLimit"');
  await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)',[id,'Teste',email]);
  await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())',[randomUUID(),id,'credential',id,await hashPassword(password)]);
  const env = { ...process.env, PORT:'19880', DATABASE_URL:databaseUrl, BETTER_AUTH_URL:'http://127.0.0.1:19880', WEB_ORIGIN:'http://127.0.0.1:5173', BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio:'ignore' });
  const call = (path, body, cookie, origin='http://127.0.0.1:5173') => fetch('http://127.0.0.1:19880'+path,{method:body?'POST':'GET', headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try {
    let ready;
    for(let i=0;i<80;i++){ if(child.exitCode!==null) throw new Error('API não iniciou'); try {ready=await call('/health');break;}catch{await delay(100);} }
    assert.equal(ready?.status,200);
    assert.deepEqual(await (await call('/api/auth/capabilities')).json(),{google:false,phoneLogin:true});
    assert.equal((await call('/api/auth/request-password-reset',{email,redirectTo:'http://127.0.0.1:5173/redefinir-senha'})).status,503);
    for (const path of ['/api/auth/sign-up/email','/api/auth/sign-up/email/']) assert.notEqual((await call(path,{name:'X',email:'outra@example.test',password})).status,200);
    assert.notEqual((await call('/api/auth/sign-in/email',{email,password:'senha-errada'})).status,200);
    const login=await call('/api/auth/sign-in/email',{email,password,rememberMe:false});
    assert.equal(login.status,200,await login.clone().text());
    assert.equal(Object.hasOwn(await login.clone().json(),'token'),false);
    const header=login.headers.get('set-cookie'); assert.ok(header); assert.match(header,/HttpOnly/i); assert.match(header,/SameSite=Lax/i);
    let cookie=header.split(';')[0];
    await identityPool.query("UPDATE public.session SET \"updatedAt\" = now() - interval '2 days' WHERE \"userId\" = $1", [id]);
    const forbidden = await call('/api/platform/overview',null,cookie);
    assert.equal(forbidden.status,403);
    assert.match(forbidden.headers.get('set-cookie') || '', /session_token/i);
    const session=await call('/api/auth/get-session',null,cookie); const sessionData=await session.json();
    assert.equal(sessionData.user.email,email); assert.equal(Object.hasOwn(sessionData.session,'token'),false);
    const sessions=await call('/api/auth/list-sessions',null,cookie); assert.equal(sessions.status,200);
    const sessionList=await sessions.json(); assert.ok(sessionList.length>0); assert.ok(sessionList.every(item=>!Object.hasOwn(item,'token')));
    assert.match(sessions.headers.get('cache-control') || '',/no-store/i);
    for (const endpoint of ['/api/auth/get-access-token','/api/auth/refresh-token']) {
      assert.equal((await call(endpoint,{providerId:'google'},cookie)).status,404);
    }
    const secondLogin=await call('/api/auth/sign-in/email',{email,password}); assert.equal(secondLogin.status,200);
    const secondCookie=secondLogin.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('/api/auth/revoke-other-sessions',{},cookie)).status,200);
    assert.equal(await (await call('/api/auth/get-session',null,secondCookie)).json(),null);
    assert.equal((await (await call('/api/auth/get-session',null,cookie)).json()).user.email,email);
    const admin = new pg.Client({connectionString: process.env.TEST_MIGRATION_DATABASE_URL});
    await admin.connect();
    try {
      await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [id]);
      await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [id, 'platform_admin']);
      const blocked = await call('/api/platform/overview',null,cookie);
      assert.equal(blocked.status,503);
      assert.equal((await blocked.json()).code,'MFA_NOT_AVAILABLE');
      await admin.query('UPDATE public.platform_administrator SET enabled = false WHERE user_id = $1', [id]);
      assert.equal((await call('/api/platform/overview',null,cookie)).status,403);
    } finally { await admin.end(); }
    const changed=await call('/api/auth/change-password',{currentPassword:password,newPassword:'Nova-senha-segura-452',revokeOtherSessions:true},cookie);
    assert.equal(changed.status,200); assert.equal(Object.hasOwn(await changed.clone().json(),'token'),false);
    cookie=changed.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await call('/api/auth/get-session',null,cookie)).json()).user.email,email);
    const evil=await call('/api/auth/sign-out',{},cookie,'https://evil.example'); assert.equal(evil.status,403);
    assert.equal((await call('/api/auth/sign-out',{},cookie)).status,200);
    assert.equal(await (await call('/api/auth/get-session',null,cookie)).json(),null);
  } finally { child.kill(); await identityPool.query('DELETE FROM public."user" WHERE id=$1',[id]); await identityPool.query('DELETE FROM public."rateLimit"'); const cleanup = new pg.Client({connectionString: process.env.TEST_MIGRATION_DATABASE_URL}); await cleanup.connect(); try { await cleanup.query('DELETE FROM public.platform_access_audit WHERE subject_user_id=$1', [id]); } finally { await cleanup.end(); } await client.end(); }
});
