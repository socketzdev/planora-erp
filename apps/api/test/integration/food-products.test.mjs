import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import {bindActiveRuntimeSession} from './runtime-session-fixture.mjs';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const runtimeUrl = process.env.TEST_DATABASE_URL, migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[runtimeUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username !== user || url.search || url.hash) throw new Error('Teste exige banco local isolado planora_test.');
}

test('catálogo Food persiste preços e restringe escrita e leitura à unidade autorizada', async () => {
  const owner = new pg.Client({ connectionString: migrationUrl }), runtime = new pg.Pool({ connectionString: runtimeUrl, max: 1 });
  const manager = randomUUID(), reader = randomUUID(), tenant = randomUUID(), company = randomUUID(), branchA = randomUUID(), branchB = randomUUID(), hidden = randomUUID();
  const password = 'Teste-seguro-35917', origin = 'http://127.0.0.1:5173';
  const testIp = `127.${[...randomBytes(3)].join('.')}`;
  const env = { ...process.env, PORT: '19893', DATABASE_URL: runtimeUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19893', WEB_ORIGIN: origin, PLANORA_TRUSTED_PROXY_IP: '127.0.0.1', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const endpoint = branch => `/api/tenant-contexts/${tenant}/companies/${company}/branches/${branch}/food/products`;
  const call = (path, { body, cookie, key, requestOrigin = origin, method = body === undefined ? 'GET' : 'POST' } = {}) => fetch(`http://127.0.0.1:19893${path}`, { method, headers: { origin: requestOrigin, 'x-planora-client-ip': testIp, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...(key ? { 'idempotency-key': key } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  await owner.connect();
  try {
    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await call('/health'); break; } catch { await delay(100); } }
    assert.equal((await call(endpoint(branchA))).status, 401);
    const hash = await hashPassword(password);
    for (const id of [manager, reader]) {
      await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [id, 'Conta de teste', `${id}@example.test`]);
      await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, hash]);
    }
    await owner.query('INSERT INTO public.tenant (id,name) VALUES ($1,$2)', [tenant, 'Tenant teste']);
    await owner.query('INSERT INTO public.company (tenant_id,id,name) VALUES ($1,$2,$3)', [tenant, company, 'Pizzaria teste']);
    await owner.query('INSERT INTO public.tenant_membership (tenant_id,user_id) VALUES ($1,$2),($1,$3)', [tenant, manager, reader]);
    await owner.query('INSERT INTO public.membership_company_scope (tenant_id,user_id,company_id) VALUES ($1,$2,$3),($1,$4,$3)', [tenant, manager, company, reader]);
    await owner.query('INSERT INTO public.branch (tenant_id,company_id,id,name) VALUES ($1,$2,$3,$4),($1,$2,$5,$6),($1,$2,$7,$8)', [tenant, company, branchA, 'Centro', branchB, 'Norte', hidden, 'Sem escopo']);
    await owner.query('INSERT INTO public.membership_branch_scope (tenant_id,user_id,company_id,branch_id) VALUES ($1,$2,$3,$4),($1,$5,$3,$4),($1,$2,$3,$6)', [tenant, manager, company, branchA, reader, branchB]);
    await owner.query("INSERT INTO public.company_profile (tenant_id,company_id,email,country,timezone,currency,locale,ecosystem_id,segment_name) VALUES ($1,$2,'test@example.test','BR','America/Fortaleza','BRL','pt-BR','food','Pizzarias')", [tenant, company]);
    await owner.query("INSERT INTO public.food_table_permission (tenant_id,company_id,branch_id,user_id,permission) VALUES ($1,$2,$3,$4,'manage')", [tenant, company, branchA, reader]);
    await owner.query("INSERT INTO public.food_product_permission (tenant_id,company_id,branch_id,user_id,permission) VALUES ($1,$2,$3,$4,'manage'),($1,$2,$5,$4,'manage')", [tenant, company, branchA, manager, branchB]);
    const login = async id => { const response = await call('/api/auth/sign-in/email', { body: { email: `${id}@example.test`, password } }); assert.equal(response.status, 200); return response.headers.get('set-cookie').split(';')[0]; };
    const managerCookie = await login(manager), readerCookie = await login(reader), path = endpoint(branchA);
    const product = { name: 'Pizza Calabresa', description: 'Grande', category: 'Pizzas', priceCents: 6990 }, key = randomUUID();
    assert.equal((await call(path, { cookie: managerCookie, body: product, key, requestOrigin: 'https://example.test' })).status, 403);
    assert.equal((await call(path, { cookie: readerCookie, body: product, key })).status, 403);
    assert.equal((await call(endpoint(hidden), { cookie: managerCookie })).status, 404);
    assert.deepEqual((await (await call(path, { cookie: readerCookie })).json()).products, []);
    for (const invalid of [{ ...product, priceCents: -1 }, { ...product, priceCents: 69.9 }, { ...product, category: 'Qualquer' }, { ...product, extra: true }]) assert.equal((await call(path, { cookie: managerCookie, body: invalid, key: randomUUID() })).status, 400);
    const created = await call(path, { cookie: managerCookie, body: product, key }); assert.equal(created.status, 201);
    const first = await created.json(); assert.equal(first.product.priceCents, 6990);
    const replay = await call(path, { cookie: managerCookie, body: product, key }); assert.equal(replay.status, 200); assert.equal((await replay.json()).product.id, first.product.id);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...product, priceCents: 7000 }, key })).status, 409);
    assert.equal((await call(path, { cookie: managerCookie, body: { ...product, name: 'pizza calabresa' }, key: randomUUID() })).status, 409);
    const concurrentKey = randomUUID(), other = { ...product, name: 'Hambúrguer', category: 'Lanches', priceCents: 3290 };
    const concurrent = await Promise.all([call(path, { cookie: managerCookie, body: other, key: concurrentKey }), call(path, { cookie: managerCookie, body: other, key: concurrentKey })]);
    assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 201]);
    assert.equal((await concurrent[0].json()).product.id, (await concurrent[1].json()).product.id);
    assert.equal((await call(endpoint(branchB), { cookie: managerCookie, body: product, key: randomUUID() })).status, 201);
    assert.equal((await (await call(path, { cookie: managerCookie })).json()).products.length, 2);
    const db = await runtime.connect();
    try {
      await db.query('BEGIN');
      await db.query("SELECT set_config('planora.user_id',$1,true),set_config('planora.tenant_id',$2,true)",[reader,tenant]);
      assert.equal((await db.query('SELECT public.food_company_enabled($1,$2) AS allowed',[tenant,company])).rows[0].allowed,false,
        'SECURITY DEFINER authorization refuses a GUC without identity-session binding');
      await db.query("SELECT set_config('planora.user_id',$1,true)",[manager]);
      assert.equal((await db.query('SELECT public.food_lock_product_manage($1,$2,$3) AS allowed',[tenant,company,branchA])).rows[0].allowed,false,
        'Forged manager identity must not bypass SECURITY DEFINER permission locks');
      await db.query("SELECT set_config('planora.user_id',$1,true)",[reader]);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM public.food_product')).rows[0].n,0,
        'Forged user/tenant GUC without active identity session cannot read Food products');
      await bindActiveRuntimeSession(identityPool,db,reader,tenant);
      assert.deepEqual(new Set((await db.query('SELECT branch_id FROM public.food_product')).rows.map(row => row.branch_id)), new Set([branchA]));
      await db.query('ROLLBACK');
    } finally { db.release(); }
    const lock = await runtime.connect();
    try {
      await lock.query('BEGIN'); await bindActiveRuntimeSession(identityPool,lock,manager,tenant);
      assert.equal((await lock.query('SELECT public.food_lock_product_manage($1,$2,$3) AS allowed', [tenant, company, branchA])).rows[0].allowed, true);
      await owner.query('BEGIN'); await owner.query("SET LOCAL lock_timeout='250ms'");
      await assert.rejects(owner.query('DELETE FROM public.food_product_permission WHERE tenant_id=$1 AND branch_id=$2 AND user_id=$3', [tenant, branchA, manager]), error => error.code === '55P03');
      await owner.query('ROLLBACK'); await lock.query('COMMIT');
    } finally { await owner.query('ROLLBACK'); await lock.query('ROLLBACK'); lock.release(); }
    assert.equal((await runtime.query('SELECT id FROM public.food_product')).rowCount, 0);
  } finally {
    child.kill(); await owner.query('DELETE FROM public.tenant WHERE id=$1', [tenant]);
    await identityPool.query('DELETE FROM public."user" WHERE id=ANY($1::text[])', [[manager, reader]]); await runtime.end(); await owner.end();
  }
});
