import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { tenantList } from '../../dist/auth/tenant-context.js';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const runtimeUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[runtimeUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
  const parsed = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) || parsed.username !== user || parsed.search || parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');
}

test('contexto autenticado restringe tenants, empresas e unidades e não vaza pelo pool', async () => {
  const owner = new pg.Client({ connectionString: migrationUrl });
  const pool = new pg.Pool({ connectionString: runtimeUrl, max: 1 });
  const a = randomUUID(); const a2 = randomUUID(); const b = randomUUID(); const probeSession=randomUUID(); const a2Session=randomUUID(); const bSession=randomUUID();
  const tenantA = randomUUID(); const tenantB = randomUUID();
  const companyA = randomUUID(); const companyA2 = randomUUID(); const companyB = randomUUID();
  const branchA = randomUUID(); const branchHidden = randomUUID(); const branchA2 = randomUUID(); const branchB = randomUUID();
  const password = 'Teste-seguro-35917';
  const env = { ...process.env, PORT: '19890', DATABASE_URL: runtimeUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19890', WEB_ORIGIN: 'http://127.0.0.1:5173', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const call = (path, body, cookie, headers = {}) => fetch(`http://127.0.0.1:19890${path}`, { method: body ? 'POST' : 'GET', headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const probe = targetPool => {
    let status; let body;
    const response = { setHeader() {}, writeHead(code) { status = code; return this; }, end(value) { body = JSON.parse(value); } };
    const service = { pool: targetPool, auth: { api: { getSession: async () => ({ response: { user: { id: a },session:{id:probeSession} }, headers: { getSetCookie: () => [] } }) } } };
    return { done: tenantList({ headers: { cookie: 'session=fixture' }, url: '/api/tenant-contexts' }, response, service), result: () => ({ status, body }) };
  };
  await owner.connect();
  try {
    await identityPool.query('DELETE FROM public."rateLimit"');
    for (const id of [a, a2, b]) {
      await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [id, 'Conta de teste', `${id}@example.test`]);
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, await hashPassword(password)]);
    }
    for (const [session,user] of [[probeSession,a],[a2Session,a2],[bSession,b]]) await identityPool.query('INSERT INTO public.session (id,token,"userId","expiresAt","updatedAt") VALUES ($1,$2,$3,now()+interval \'1 hour\',now())',[session,randomUUID(),user]);
    await owner.query('INSERT INTO public.tenant (id, name) VALUES ($1,$2),($3,$4)', [tenantA, 'Tenant A', tenantB, 'Tenant B']);
    await owner.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2),($1,$3),($4,$5),($4,$3)', [tenantA, a, a2, tenantB, b]);
    await owner.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3),($1,$4,$5),($6,$7,$8)', [tenantA, companyA, 'Empresa A1', companyA2, 'Empresa A2', tenantB, companyB, 'Empresa B']);
    await owner.query('INSERT INTO public.branch (tenant_id,company_id,id,name) VALUES ($1,$2,$3,$4),($1,$2,$12,$13),($1,$5,$6,$7),($8,$9,$10,$11)', [tenantA, companyA, branchA, 'Unidade A1', companyA2, branchA2, 'Unidade A2', tenantB, companyB, branchB, 'Unidade B', branchHidden, 'Unidade sem escopo']);
    await owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3),($1,$4,$5),($6,$7,$8),($6,$4,$8)', [tenantA, a, companyA, a2, companyA2, tenantB, b, companyB]);
    await owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4),($1,$5,$6,$7),($8,$9,$10,$11),($8,$5,$10,$11)', [tenantA, a, companyA, branchA, a2, companyA2, branchA2, tenantB, b, companyB, branchB]);

    for (const table of ['tenant', 'tenant_membership', 'company', 'branch', 'membership_company_scope', 'membership_branch_scope']) {
      assert.equal(Number((await pool.query(`SELECT count(*) AS count FROM public.${table}`)).rows[0].count), 0, `${table} sem contexto deve falhar fechado`);
      for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
        const privileges = await pool.query('SELECT has_table_privilege(current_user,$1,$2) AS allowed', [`public.${table}`, privilege]);
        assert.equal(privileges.rows[0].allowed, false);
      }
    }
    await assert.rejects(owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3)', [tenantA, a, companyB]), error => error.code === '23503');
    await assert.rejects(owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4)', [tenantA, a, companyA, branchA2]), error => error.code === '23503');

    const db = await pool.connect();
    try {
      const pid = (await db.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true), set_config('planora.tenant_id',$2,true)", [a, tenantA]);
      // Forging user and tenant GUCs cannot authorize data without a matching active session.
      assert.equal((await db.query('SELECT id FROM public.company')).rowCount,0);
      assert.equal((await db.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,false);
      await db.query("SELECT set_config('planora.session_id',$1,true)",[bSession]);
      assert.equal((await db.query('SELECT id FROM public.company')).rowCount,0,'session of another user is rejected');
      await db.query("SELECT set_config('planora.session_id',$1,true)",[probeSession]);
      assert.equal((await db.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,true);
      assert.deepEqual((await db.query('SELECT id FROM public.company ORDER BY id')).rows.map(row => row.id), [companyA]);
      assert.deepEqual((await db.query('SELECT id FROM public.branch ORDER BY id')).rows.map(row => row.id), [branchA]);
      assert.equal((await db.query('SELECT id FROM public.company WHERE id=$1', [companyA2])).rowCount, 0);
      assert.equal((await db.query('SELECT id FROM public.branch WHERE id=$1', [branchHidden])).rowCount, 0);
      await db.query('COMMIT');
      assert.equal((await db.query('SELECT pg_backend_pid() AS pid')).rows[0].pid, pid);
      assert.equal((await db.query('SELECT id FROM public.company')).rowCount, 0);
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true), set_config('planora.tenant_id',$2,true), set_config('planora.session_id',$3,true)", [b, tenantB, bSession]);
      assert.deepEqual((await db.query('SELECT id FROM public.company')).rows.map(row => row.id), [companyB]);
      await db.query('ROLLBACK');
      assert.equal((await db.query('SELECT id FROM public.branch')).rowCount, 0);
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true), set_config('planora.tenant_id',$2,true), set_config('planora.session_id',$3,true)", [a2, tenantA, a2Session]);
      assert.deepEqual((await db.query('SELECT company_id FROM public.membership_company_scope')).rows.map(row => row.company_id), [companyA2]);
      assert.deepEqual((await db.query('SELECT branch_id FROM public.membership_branch_scope')).rows.map(row => row.branch_id), [branchA2]);
      await db.query('ROLLBACK');
      // Revoked sessions cannot continue authorizing a SQL context.
      await identityPool.query("UPDATE public.session SET \"expiresAt\"=clock_timestamp()-interval '1 second' WHERE id=$1",[bSession]);
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true), set_config('planora.tenant_id',$2,true), set_config('planora.session_id',$3,true)",[b,tenantB,bSession]);
      assert.equal((await db.query('SELECT public.planora_runtime_session_valid() AS valid')).rows[0].valid,false);
      assert.equal((await db.query('SELECT id FROM public.company')).rowCount,0);
      await db.query('ROLLBACK');
    } finally { db.release(); }
    await pool.query("SELECT set_config('planora.user_id',$1,false), set_config('planora.tenant_id',$2,false), set_config('planora.session_id',$3,false)", [b, tenantB, bSession]);
    const resetProbe = probe(pool); await resetProbe.done;
    assert.equal(resetProbe.result().status, 200);
    assert.deepEqual(resetProbe.result().body.tenants.map(row => row.id), [tenantA]);
    assert.equal((await pool.query('SELECT id FROM public.company')).rowCount, 0);
    assert.equal((await pool.query('SELECT id FROM public.branch')).rowCount, 0);
    await identityPool.query('UPDATE public.session SET "expiresAt"=clock_timestamp()+interval \'500 milliseconds\' WHERE id=$1',[probeSession]);
    const expiringPool={query(...args) {return pool.query(...args);},async connect() {
      const client=await pool.connect();
      return {async query(...args) {const result=await client.query(...args);if (String(args[0]).includes('SELECT id, name FROM public.tenant WHERE')) await delay(800);return result;},release(discard) {client.release(discard);}};
    }};
    const expiredProbe=probe(expiringPool);await expiredProbe.done;
    assert.equal(expiredProbe.result().status,401);
    await identityPool.query('UPDATE public.session SET "expiresAt"=clock_timestamp()+interval \'1 hour\' WHERE id=$1',[probeSession]);
    let checked; let unblock;
    const checkedPromise = new Promise(resolve => { checked = resolve; });
    const unblockPromise = new Promise(resolve => { unblock = resolve; });
    const instrumentedPool = { query(...args) {return pool.query(...args);}, async connect() {
      const client = await pool.connect();
      return { async query(...args) { const result = await client.query(...args); if (String(args[0]).includes('FROM pg_roles r')) { checked(); await unblockPromise; } return result; }, release(discard) { client.release(discard); } };
    } };
    const lockProbe = probe(instrumentedPool);
    try {
      await Promise.race([checkedPromise, delay(5000).then(() => { throw new Error('verificação de papel não iniciou'); })]);
      await owner.query('BEGIN');
      await owner.query("SET LOCAL lock_timeout = '250ms'");
      await assert.rejects(owner.query('ALTER TABLE public.tenant DISABLE ROW LEVEL SECURITY'), error => error.code === '55P03');
    } finally {
      await owner.query('ROLLBACK');
      unblock();
      await lockProbe.done;
    }
    assert.equal(lockProbe.result().status, 200);
    await owner.query('BEGIN');
    try {
      await owner.query('LOCK TABLE public.branch IN ACCESS EXCLUSIVE MODE');
      const maintenanceProbe = probe(pool); await maintenanceProbe.done;
      assert.equal(maintenanceProbe.result().status, 503);
    } finally { await owner.query('ROLLBACK'); }

    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await call('/health'); break; } catch { await delay(100); } }
    assert.equal((await call('/api/tenant-contexts')).status, 401);
    const loginA = await call('/api/auth/sign-in/email', { email: `${a}@example.test`, password });
    assert.equal(loginA.status, 200); const cookieA = loginA.headers.get('set-cookie').split(';')[0];
    const loginA2 = await call('/api/auth/sign-in/email', { email: `${a2}@example.test`, password });
    assert.equal(loginA2.status, 200); const cookieA2 = loginA2.headers.get('set-cookie').split(';')[0];
    const loginB = await call('/api/auth/sign-in/email', { email: `${b}@example.test`, password });
    assert.equal(loginB.status, 200); const cookieB = loginB.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await (await call('/api/tenant-contexts', null, cookieA)).json()).tenants.map(row => row.id), [tenantA]);
    assert.deepEqual(new Set((await (await call('/api/tenant-contexts', null, cookieA2)).json()).tenants.map(row => row.id)), new Set([tenantA, tenantB]));
    assert.deepEqual((await (await call('/api/tenant-contexts', null, cookieA, { 'x-tenant-id': tenantB, 'x-user-id': b })).json()).tenants.map(row => row.id), [tenantA]);
    assert.equal((await call(`/api/tenant-contexts/${tenantB}`, null, cookieA)).status, 404);
    assert.equal((await call('/api/tenant-contexts/not-a-uuid', null, cookieA)).status, 404);
    assert.deepEqual((await (await call(`/api/tenant-contexts/${tenantA.toUpperCase()}`, null, cookieA)).json()).companies.map(row => row.id), [companyA]);
    assert.equal((await call('/api/tenant-contexts?cursor=', null, cookieA)).status, 400);
    const [contextA, contextA2, contextB] = await Promise.all([call(`/api/tenant-contexts/${tenantA}`, null, cookieA), call(`/api/tenant-contexts/${tenantA}`, null, cookieA2), call(`/api/tenant-contexts/${tenantB}`, null, cookieB)]);
    assert.deepEqual((await contextA.json()).companies.map(row => [row.id, row.branches.map(item => item.id)]), [[companyA, [branchA]]]);
    assert.deepEqual((await contextA2.json()).companies.map(row => [row.id, row.branches.map(item => item.id)]), [[companyA2, [branchA2]]]);
    assert.deepEqual((await contextB.json()).companies.map(row => [row.id, row.branches.map(item => item.id)]), [[companyB, [branchB]]]);
    assert.equal((await call(`/api/tenant-contexts/${tenantA}/companies/${companyA2}/branches`, null, cookieA)).status, 404);

    const extraBranches = Array.from({ length: 100 }, () => randomUUID());
    await owner.query("INSERT INTO public.branch (tenant_id,company_id,id,name) SELECT $1,$2,id,'Unidade paginada' FROM unnest($3::uuid[]) AS id", [tenantA, companyA, extraBranches]);
    await owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) SELECT $1,$2,$3,id FROM unnest($4::uuid[]) AS id', [tenantA, a, companyA, extraBranches]);
    const firstBranches = (await (await call(`/api/tenant-contexts/${tenantA}`, null, cookieA)).json()).companies[0];
    assert.equal(firstBranches.branches.length, 100); assert.ok(firstBranches.nextBranchCursor);
    const moreBranches = await (await call(`/api/tenant-contexts/${tenantA}/companies/${companyA}/branches?cursor=${firstBranches.nextBranchCursor}`, null, cookieA)).json();
    assert.equal(moreBranches.nextCursor, null);
    assert.deepEqual(new Set([...firstBranches.branches, ...moreBranches.branches].map(row => row.id)), new Set([branchA, ...extraBranches]));
    const extraCompanies = Array.from({ length: 100 }, () => randomUUID());
    await owner.query("INSERT INTO public.company (tenant_id,id,name) SELECT $1,id,'Empresa paginada' FROM unnest($2::uuid[]) AS id", [tenantA, extraCompanies]);
    await owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) SELECT $1,$2,id FROM unnest($3::uuid[]) AS id', [tenantA, a, extraCompanies]);
    const firstCompanies = await (await call(`/api/tenant-contexts/${tenantA}`, null, cookieA)).json();
    assert.equal(firstCompanies.companies.length, 100); assert.ok(firstCompanies.nextCompanyCursor);
    const moreCompanies = await (await call(`/api/tenant-contexts/${tenantA}?companyCursor=${firstCompanies.nextCompanyCursor}`, null, cookieA)).json();
    assert.equal(moreCompanies.nextCompanyCursor, null);
    assert.deepEqual(new Set([...firstCompanies.companies, ...moreCompanies.companies].map(row => row.id)), new Set([companyA, ...extraCompanies]));

    const wrongEnv = { ...env, PORT: '19891', BETTER_AUTH_URL: 'http://127.0.0.1:19891', DATABASE_URL: migrationUrl };
    await identityPool.query('DELETE FROM public."rateLimit"');
    const wrongChild = spawn(process.execPath, ['dist/main.js'], { env: wrongEnv, stdio: 'ignore' });
    const wrongCall = (path, body, cookie) => fetch(`http://127.0.0.1:19891${path}`, { method: body ? 'POST' : 'GET', headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    try {
      for (let i = 0; i < 80; i++) { if (wrongChild.exitCode !== null) throw new Error('API de configuração incorreta não iniciou'); try { await wrongCall('/health'); break; } catch { await delay(100); } }
      const wrongLogin = await wrongCall('/api/auth/sign-in/email', { email: `${a}@example.test`, password });
      assert.equal(wrongLogin.status, 503);
      assert.equal((await wrongCall('/api/tenant-contexts', null, cookieA)).status, 503);
      assert.equal((await wrongCall(`/api/tenant-contexts/${tenantB}`, null, cookieA)).status, 503);
    } finally { wrongChild.kill(); }

    await owner.query("UPDATE public.tenant_membership SET status='suspended' WHERE tenant_id=$1 AND user_id=$2", [tenantA, a]);
    assert.equal((await call(`/api/tenant-contexts/${tenantA}`, null, cookieA)).status, 404);
    assert.deepEqual((await (await call('/api/tenant-contexts', null, cookieA)).json()).tenants, []);
    await owner.query("UPDATE public.tenant SET status='suspended' WHERE id=$1", [tenantB]);
    assert.equal((await call(`/api/tenant-contexts/${tenantB}`, null, cookieB)).status, 404);
    const suspended = await pool.connect();
    try {
      await suspended.query('BEGIN');
      await suspended.query("SELECT set_config('planora.user_id',$1,true), set_config('planora.tenant_id',$2,true), set_config('planora.session_id',$3,true)", [a2, tenantB, a2Session]);
      const db = suspended;
      assert.equal((await db.query('SELECT * FROM public.membership_company_scope')).rowCount, 0);
      assert.equal((await db.query('SELECT * FROM public.membership_branch_scope')).rowCount, 0);
      await suspended.query('ROLLBACK');
    } finally { suspended.release(); }
    assert.equal((await call('/api/auth/sign-out', {}, cookieA2)).status, 200);
    assert.equal((await call('/api/tenant-contexts', null, cookieA2)).status, 401);
  } finally {
    child.kill();
    if ((await owner.query("SELECT to_regclass('public.tenant') AS name")).rows[0].name) await owner.query('DELETE FROM public.tenant WHERE id = ANY($1::uuid[])', [[tenantA, tenantB]]);
    await identityPool.query('DELETE FROM public."user" WHERE id = ANY($1::text[])', [[a, a2, b]]);
    await pool.end(); await owner.end();
  }
});
