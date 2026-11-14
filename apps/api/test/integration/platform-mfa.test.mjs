import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const identityPool=new pg.Pool({connectionString:process.env.TEST_IDENTITY_DATABASE_URL,max:3});
test.after(async()=>{await identityPool.end();});

const databaseUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
const controlUrl = process.env.TEST_PLATFORM_CONTROL_DATABASE_URL;
for (const [value, user] of [[databaseUrl, 'planora_runtime'], [migrationUrl, 'planora_migration'], [controlUrl, 'planora_control']]) {
  const parsed = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) || parsed.username !== user || parsed.search || parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');
}

function totp(uri) {
  const encoded = new URL(uri).searchParams.get('secret');
  assert.ok(encoded);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const character of encoded.toUpperCase().replace(/=+$/, '')) {
    const value = alphabet.indexOf(character);
    assert.notEqual(value, -1);
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', bytes).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

function browser() {
  const cookies = new Map();
  return {
    cookies,
    async call(path, body, origin = 'http://127.0.0.1:5173', extraHeaders = {}) {
      const response = await fetch(`http://127.0.0.1:19885${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { origin, 'content-type': 'application/json', cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '), ...extraHeaders },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      for (const header of response.headers.getSetCookie()) {
        const [pair] = header.split(';');
        const index = pair.indexOf('=');
        const key = pair.slice(0, index); const value = pair.slice(index + 1);
        if (!value || /max-age=0(?:;|$)/i.test(header)) cookies.delete(key);
        else cookies.set(key, value);
      }
      return response;
    },
  };
}

function chunkedOversize() {
  return new Promise((resolve, reject) => {
    const req = request('http://127.0.0.1:19885/api/auth/sign-in/email', { method: 'POST', headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json', 'transfer-encoding': 'chunked' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.write('{"padding":"'); req.write('x'.repeat(20000)); req.end('"}');
  });
}

test('console exige TOTP válido para cada sessão e respeita revogações', async () => {
  const client = new pg.Client({ connectionString: databaseUrl });
  const admin = new pg.Client({ connectionString: migrationUrl });
  const control = new pg.Client({ connectionString: controlUrl });
  const id = randomUUID(); const email = `mfa-${id}@example.test`; const otherId = randomUUID(); const testRole = `role_${randomUUID()}`; const otherEmail = `mfa-${otherId}@example.test`; const password = 'Teste-seguro-35917';
  const tenantId = randomUUID(); const companyA = randomUUID(); const companyB = randomUUID(); const companyUnicodeA = randomUUID(); const companyUnicodeB = randomUUID(); const companyPrefix = `Diretorio ${id.slice(0, 8)}`; const unicodePrefix = `Unicode ${id.slice(0, 8)} `;
  await client.connect(); await admin.connect(); await control.connect();
  const env = { ...process.env, PORT: '19885', DATABASE_URL: databaseUrl, PLATFORM_CONTROL_DATABASE_URL: controlUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19885', WEB_ORIGIN: 'http://127.0.0.1:5173', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters', PLATFORM_MFA_SECRET: 'different-test-only-platform-secret-at-least-32-bytes' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET; delete env.GEMINI_API_KEY;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const first = browser(); const second = browser();
  try {
    await identityPool.query('DELETE FROM public."rateLimit"');
    const baseline = await admin.query("SELECT count(*) FILTER (WHERE event='role_baseline_recorded')::int AS roles, count(*) FILTER (WHERE event='permission_definition_baseline_recorded')::int AS permissions FROM public.platform_access_audit");
    assert.ok(baseline.rows[0].roles >= 9); assert.ok(baseline.rows[0].permissions >= 2);
    const snapshot = await admin.query("SELECT details->>'snapshot_id' AS id FROM public.platform_access_audit WHERE event='access_snapshot_recorded' ORDER BY occurred_at DESC LIMIT 1");
    assert.ok(snapshot.rows[0]?.id, 'auditoria deve registrar uma fotografia consistente da configuração de acesso');
    const snapshotEntries = await admin.query("SELECT count(*) FILTER (WHERE event='access_snapshot_role')::int AS roles, count(*) FILTER (WHERE event='access_snapshot_permission')::int AS permissions, count(*) FILTER (WHERE event='access_snapshot_role_permission')::int AS grants FROM public.platform_access_audit WHERE details->>'snapshot_id'=$1", [snapshot.rows[0].id]);
    assert.ok(snapshotEntries.rows[0].roles >= 9); assert.ok(snapshotEntries.rows[0].permissions >= 2); assert.ok(snapshotEntries.rows[0].grants >= 10);
    await client.query('CREATE TEMP TABLE fake_role_grant (user_id text, role_id text)');
    await assert.rejects(client.query('CREATE TRIGGER fake_grant AFTER INSERT ON fake_role_grant FOR EACH ROW EXECUTE FUNCTION public.audit_platform_role_assignment()'), error => error.code === '42501');
    const functions = await client.query("SELECT has_function_privilege(current_user, 'public.audit_platform_administrator()', 'EXECUTE') AS admin_audit, has_function_privilege(current_user, 'public.audit_platform_role_assignment()', 'EXECUTE') AS role_audit, has_function_privilege(current_user, 'public.audit_platform_permission_change()', 'EXECUTE') AS permission_audit, has_function_privilege(current_user, 'public.audit_platform_role_policy()', 'EXECUTE') AS policy_audit");
    assert.deepEqual(functions.rows[0], { admin_audit:false, role_audit:false, permission_audit:false, policy_audit:false });
    for (const table of ['platform_administrator_role', 'platform_role_permission', 'platform_access_audit']) {
      await admin.query('BEGIN');
      let denied = false;
      try { await admin.query(`TRUNCATE public.${table}`); } catch { denied = true; }
      finally { await admin.query('ROLLBACK'); }
      assert.equal(denied, true);
    }
    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [id, 'Teste', email]);
    await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, await hashPassword(password)]);
    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await first.call('/health'); break; } catch { await delay(100); } }
    assert.equal((await first.call('/api/platform/ecosystems')).status, 401);
    assert.equal((await first.call('/api/platform/roles')).status, 401);
    assert.equal((await first.call('/api/platform/companies')).status, 401);
    const activationPath=`/api/platform/companies/${tenantId}/${companyA}/activation-readiness`;
    assert.equal((await first.call(activationPath)).status,401);
    const aiRequest={message:'Quais empresas estão pendentes?',history:[],consent:true};
    assert.equal((await first.call('/api/platform/ai/chat',aiRequest)).status,401);
    assert.equal((await first.call('/api/auth/sign-in/email', { padding: 'x'.repeat(20000) })).status, 413);
    assert.equal(await chunkedOversize(), 413);
    assert.equal((await first.call('/api/auth/sign-in/email', { email, password })).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    assert.equal((await first.call('/api/platform/roles')).status, 403);
    assert.equal((await first.call('/api/platform/companies')).status, 403);
    assert.equal((await first.call(activationPath)).status,403);
    assert.equal((await first.call('/api/platform/ai/chat',aiRequest)).status,403);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: '123456' })).status, 403);
    assert.equal((await first.call('/api/auth/two-factor/enable', { password })).status, 403);
    await admin.query('INSERT INTO public.platform_role (id,name) VALUES ($1,$2)', [testRole, `Perfil ${testRole}`]);
    const concurrent = new pg.Client({ connectionString: migrationUrl });
    await concurrent.connect();
    try {
      const snapshotMigration = await readFile(new URL('../../migrations/0020_consistent_access_snapshot.sql', import.meta.url), 'utf8');
      await admin.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await admin.query('SELECT count(*) FROM public.platform_role');
      await assert.rejects(admin.query(snapshotMigration), error => error.code === '0A000');
      await admin.query('ROLLBACK');

      await concurrent.query('BEGIN');
      await concurrent.query('LOCK TABLE public.platform_administrator_role IN ROW EXCLUSIVE MODE');
      await admin.query('BEGIN');
      await assert.rejects(admin.query(snapshotMigration), error => error.code === '55P03');
      await admin.query('ROLLBACK');
      await concurrent.query('ROLLBACK');

      await admin.query('BEGIN');
      await admin.query('INSERT INTO public.platform_administrator (user_id, enabled) VALUES ($1, false)', [id]);
      await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [id, testRole]);
      await admin.query(snapshotMigration);
      const captured = await admin.query("SELECT details->>'snapshot_id' AS id FROM public.platform_access_audit WHERE event='access_snapshot_recorded' ORDER BY occurred_at DESC LIMIT 1");
      const differences = await admin.query(`
        WITH expected AS (
          SELECT 'access_snapshot_administrator'::text AS event, user_id AS subject_user_id, NULL::text AS role_id, NULL::text AS permission_code, jsonb_build_object('enabled', enabled, 'created_at', created_at) AS details FROM public.platform_administrator
          UNION ALL SELECT 'access_snapshot_role', NULL, id, NULL, jsonb_build_object('name', name, 'recovery_only', recovery_only) FROM public.platform_role
          UNION ALL SELECT 'access_snapshot_permission', NULL, NULL, code, jsonb_build_object('description', description) FROM public.platform_permission
          UNION ALL SELECT 'access_snapshot_role_permission', NULL, role_id, permission_code, '{}'::jsonb FROM public.platform_role_permission
          UNION ALL SELECT 'access_snapshot_assignment', user_id, role_id, NULL, jsonb_build_object('assigned_at', assigned_at) FROM public.platform_administrator_role
        ), recorded AS (
          SELECT event, subject_user_id, role_id, permission_code, details - 'snapshot_id' AS details
          FROM public.platform_access_audit WHERE details->>'snapshot_id'=$1 AND event <> 'access_snapshot_recorded'
        )
        SELECT 'missing' AS difference, * FROM (SELECT * FROM expected EXCEPT ALL SELECT * FROM recorded) missing
        UNION ALL SELECT 'extra' AS difference, * FROM (SELECT * FROM recorded EXCEPT ALL SELECT * FROM expected) extra
      `, [captured.rows[0].id]);
      assert.deepEqual(differences.rows, []);
      await concurrent.query('BEGIN');
      await concurrent.query("SET LOCAL lock_timeout = '250ms'");
      await assert.rejects(concurrent.query('UPDATE public.platform_role SET name=$2 WHERE id=$1', [testRole, 'Concorrente']), error => error.code === '55P03');
    } finally {
      await concurrent.query('ROLLBACK');
      await concurrent.end();
      await admin.query('ROLLBACK');
    }
    await admin.query('BEGIN');
    let roleIdChangeDenied = false;
    try { await admin.query('UPDATE public.platform_role SET id=$2 WHERE id=$1', [testRole, `${testRole}_renamed`]); } catch { roleIdChangeDenied = true; }
    finally { await admin.query('ROLLBACK'); }
    assert.equal(roleIdChangeDenied, true);
    const roleCreated = await admin.query('SELECT event FROM public.platform_access_audit WHERE role_id=$1 AND subject_user_id IS NULL', [testRole]);
    assert.ok(roleCreated.rows.some(row=>row.event === 'role_created'));
    await admin.query('BEGIN');
    try {
      await admin.query("DELETE FROM public.platform_role_permission WHERE permission_code='platform.access.read'");
      await admin.query("DELETE FROM public.platform_permission WHERE code='platform.access.read'");
      await admin.query("SELECT set_config('planora.audit_reason', 'motivo anterior', true)");
      const migration = await readFile(new URL('../../migrations/0023_platform_access_catalog.sql', import.meta.url), 'utf8');
      await admin.query(migration);
      await admin.query('UPDATE public.platform_role SET name=$2 WHERE id=$1', [testRole, `Revisão ${testRole}`]);
      const recorded = await admin.query("SELECT reason FROM public.platform_access_audit WHERE role_id=$1 AND event='role_renamed' ORDER BY occurred_at DESC LIMIT 1", [testRole]);
      assert.equal(recorded.rows[0].reason, 'motivo anterior');
    } finally { await admin.query('ROLLBACK'); }
    await admin.query('UPDATE public.platform_role SET name=$2 WHERE id=$1', [testRole, `Perfil alterado ${testRole}`]);
    const roleRenamed = await admin.query('SELECT event FROM public.platform_access_audit WHERE role_id=$1 AND subject_user_id IS NULL', [testRole]);
    assert.ok(roleRenamed.rows.some(row=>row.event === 'role_renamed'));
    await admin.query('INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ($1,$2)', [testRole, 'platform.overview.read']);
    const roleAudit = await admin.query('SELECT event FROM public.platform_access_audit WHERE role_id=$1 AND subject_user_id IS NULL', [testRole]);
    assert.ok(roleAudit.rows.some(row=>row.event === 'permission_added'));
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [id]);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [id, 'platform_admin']);
    let response = await first.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_SETUP_REQUIRED');
    assert.equal((await first.call('/api/platform/ecosystems')).status, 428);
    assert.equal((await first.call('/api/platform/roles')).status, 428);
    assert.equal((await first.call('/api/platform/companies')).status, 428);
    // A deliberate postpone action yields a short, session-bound read-only grant.
    assert.equal((await first.call('/api/platform/skip-mfa', {}, 'https://evil.example')).status, 403);
    assert.equal((await first.call('/api/platform/skip-mfa', {extra:true})).status, 400);
    const postponed=await first.call('/api/platform/skip-mfa', {});
    assert.equal(postponed.status,200,await postponed.clone().text());
    const skipCookie=postponed.headers.getSetCookie().find(h=>h.startsWith('planora_platform_mfa_skip_v1='));
    assert.match(skipCookie,/HttpOnly/);assert.match(skipCookie,/SameSite=Strict/);
    assert.match(skipCookie,/Max-Age=3600/);
    const limited=await first.call('/api/platform/access');
    assert.equal(limited.status,200);
    const limitedData=await limited.json();
    assert.equal(limitedData.code,'READY');
    assert.equal(limitedData.limited,true);
    assert.ok(limitedData.permissions.includes('platform.overview.read'));
    assert.equal(limitedData.permissions.includes('platform.companies.create'),false);
    assert.equal(limitedData.permissions.includes('platform.sessions.manage'),false);
    assert.equal((await first.call('/api/platform/overview')).status,200);
    assert.equal((await first.call('/api/platform/companies')).status,428);
    assert.equal((await first.call('/api/platform/sessions/0123456789/revoke',{})).status,428,'privileged session changes still require TOTP');
    // A second browser with a different session never inherits the skip grant.
    second.cookies.set('planora_platform_mfa_skip_v1',first.cookies.get('planora_platform_mfa_skip_v1'));
    assert.equal((await second.call('/api/platform/access')).status,401);
    second.cookies.delete('planora_platform_mfa_skip_v1');
    assert.equal((await first.call('/api/auth/two-factor/enable', { password }, 'https://evil.example')).status, 403);
    response = await first.call('/api/auth/two-factor/enable', { password, method: 'totp' });
    assert.equal(response.status, 200);
    const setup = await response.json();
    assert.ok(setup.totpURI);
    // A pending factor rotates the generation; an old skip cookie must stop working.
    assert.equal((await first.call('/api/platform/access')).status,428);
    const repeated = await first.call('/api/auth/two-factor/enable', { password, method: 'totp' });
    assert.equal(repeated.status, 409);
    const resume = await first.call('/api/auth/two-factor/get-totp-uri', { password });
    assert.equal(resume.status, 200);
    assert.equal(new URL((await resume.json()).totpURI).searchParams.get('secret'), new URL(setup.totpURI).searchParams.get('secret'));
    response = await first.call('/api/auth/two-factor/verify-totp', { code: totp(setup.totpURI) });
    assert.equal(response.status, 200);
    response = await first.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_REQUIRED');
    assert.equal((await first.call('/api/platform/ecosystems')).status, 428);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) }, 'https://evil.example')).status, 403);
    const badCode = totp(setup.totpURI) === '000000' ? '000001' : '000000';
    assert.equal((await first.call('/api/platform/verify-mfa', { code: badCode })).status, 401);
    response = await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) });
    assert.equal(response.status, 200);
    const proofHeader = response.headers.getSetCookie().find(header => header.startsWith('planora_platform_mfa_v2=') && /Max-Age=900/i.test(header));
    assert.match(proofHeader, /HttpOnly/i);
    assert.match(proofHeader, /SameSite=Strict/i);
    assert.match(proofHeader, /Max-Age=900/i);
    assert.equal((await first.call('/api/platform/skip-mfa',{})).status,403,'activated TOTP cannot be skipped');
    assert.equal((await first.call('/api/auth/two-factor/disable', { password })).status, 404);
    response = await first.call('/api/platform/overview');
    assert.equal(response.status, 200);
    const overview = await response.json();
    assert.equal(overview.code, 'READY');
    assert.ok(overview.permissions.includes('platform.overview.read'));
    assert.ok(overview.permissions.includes('platform.catalog.read'));
    assert.ok(overview.permissions.includes('platform.access.read'));
    assert.ok(overview.permissions.includes('platform.companies.read'));
    assert.equal((await first.call(activationPath)).status,404);
    assert.equal((await first.call('/api/platform/ai/chat',aiRequest,'https://evil.example')).status,403);
    assert.equal((await first.call('/api/platform/ai/chat',{message:'Oi',history:[]})).status,400);
    const noKey=await first.call('/api/platform/ai/chat',aiRequest);
    assert.equal(noKey.status,503);
    assert.equal((await noKey.json()).code,'AI_NOT_CONFIGURED');
    const beforeMetrics = await first.call('/api/platform/company-metrics');
    assert.equal(beforeMetrics.status, 200);
    const beforeTotal = BigInt((await beforeMetrics.json()).totalCompanies);
    await admin.query('INSERT INTO public.tenant (id,name) VALUES ($1,$2)', [tenantId, `Cliente ${id}`]);
    await admin.query(`INSERT INTO public.company (tenant_id,id,name,created_at) VALUES
      ($1,$2,$3,'2026-11-02 12:00:00.123456+00'),($1,$4,$5,'2026-11-02 12:00:00.123455+00'),
      ($1,$6,$7,'2026-11-02 12:00:00.123456+00'),($1,$8,$9,'2026-11-02 12:00:00.123455+00')`, [tenantId, companyA, `${companyPrefix} Alfa`, companyB, `${companyPrefix} Beta`, companyUnicodeA, `${unicodePrefix}${'😀'.repeat(101)} A`, companyUnicodeB, `${unicodePrefix}${'😀'.repeat(101)} B`]);
    const metrics = await first.call('/api/platform/company-metrics');
    assert.equal(metrics.status, 200);
    assert.equal(BigInt((await metrics.json()).totalCompanies), beforeTotal + 4n);
    const activation=await first.call(activationPath);
    assert.equal(activation.status,200);
    const preflight=(await activation.json()).readiness;
    assert.equal(preflight.readOnly,true);
    assert.equal(preflight.requiresExplicitApproval,true);
    assert.equal(preflight.readyForManualApproval,false);
    assert.equal(preflight.financialProof,'not_verified');
    assert.equal(preflight.tenantStatus,'active');
    assert.ok(preflight.blockers.includes('TENANT_NOT_PENDING'),'empresa já ativa nunca é candidata a reativação');
    for(const reason of ['PROFILE_INCOMPLETE','PROVISION_JOB_NOT_READY','VALIDATION_NOT_COMPLETED','OWNER_NOT_ACCEPTED','ELIGIBLE_CONTRACT_REQUIRED'])
      assert.ok(preflight.blockers.includes(reason),reason);
    assert.equal((await admin.query('SELECT COUNT(*)::int AS count FROM public.platform_activation_check_audit WHERE actor_user_id=$1 AND tenant_id=$2 AND company_id=$3',[id,tenantId,companyA])).rows[0].count,1);
    await assert.rejects(control.query('SELECT * FROM public.platform_activation_check_audit'),error=>error.code==='42501');
    const firstPage = await first.call(`/api/platform/companies?query=${encodeURIComponent(companyPrefix)}&limit=1`);
    assert.equal(firstPage.status, 200);
    const firstData = await firstPage.json();
    assert.deepEqual(firstData.companies.map(row => row.id), [companyA]);
    assert.ok(firstData.nextCursor);
    // A paginação não pode depender de o registro anterior ainda existir.
    await admin.query('DELETE FROM public.company WHERE tenant_id=$1 AND id=$2', [tenantId, companyA]);
    const secondPage = await first.call(`/api/platform/companies?query=${encodeURIComponent(companyPrefix)}&limit=1&cursor=${encodeURIComponent(firstData.nextCursor)}`);
    assert.equal(secondPage.status, 200);
    assert.deepEqual((await secondPage.json()).companies.map(row => row.id), [companyB]);
    await admin.query("INSERT INTO public.company (tenant_id,id,name,created_at) VALUES ($1,$2,$3,'2026-11-02 12:00:00.123456+00')", [tenantId, companyA, `${companyPrefix} Alfa`]);
    assert.equal((await first.call('/api/platform/companies?limit=0')).status, 400);
    assert.equal((await first.call('/api/platform/companies?cursor=invalid')).status, 400);
    const unicodeFirst = await (await first.call(`/api/platform/companies?query=${encodeURIComponent(unicodePrefix.trim())}&limit=1`)).json();
    assert.deepEqual(unicodeFirst.companies.map(row => row.id), [companyUnicodeA]);
    await admin.query('UPDATE public.company SET name=$3 WHERE tenant_id=$1 AND id=$2', [tenantId, companyUnicodeA, 'Nome alterado']);
    const unicodeSecond = await (await first.call(`/api/platform/companies?query=${encodeURIComponent(unicodePrefix.trim())}&limit=1&cursor=${encodeURIComponent(unicodeFirst.nextCursor)}`)).json();
    assert.deepEqual(unicodeSecond.companies.map(row => row.id), [companyUnicodeB]);
    for (const createdAt of ['2026-11-02T12:00:00.123456Z', null]) {
      await admin.query('UPDATE public.company SET created_at=$3 WHERE tenant_id=$1 AND id=ANY($2::uuid[])', [tenantId, [companyA, companyB], createdAt]);
      const query = `/api/platform/companies?query=${encodeURIComponent(companyPrefix)}&limit=1`;
      const pageOne = await (await first.call(query)).json();
      assert.ok(pageOne.nextCursor);
      const pageTwoResponse = await first.call(`${query}&cursor=${encodeURIComponent(pageOne.nextCursor)}`);
      assert.equal(pageTwoResponse.status, 200);
      const pageTwo = await pageTwoResponse.json();
      assert.deepEqual(new Set([...pageOne.companies, ...pageTwo.companies].map(row => row.id)), new Set([companyA, companyB]));
    }
    assert.equal((await client.query('SELECT id FROM public.company WHERE tenant_id=$1', [tenantId])).rowCount, 0);
    await assert.rejects(client.query('SELECT * FROM public.platform_company_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', ['invalid', 'invalid', randomUUID(), randomUUID(), '[]', '', null, null, null, 2]), error => error.code === '42501');
    await assert.rejects(control.query('SELECT id FROM public.company'), error => error.code === '42501');
    const sessionId = (await (await first.call('/api/auth/get-session')).json()).session.id;
    const state = await admin.query(`SELECT a.grant_id, u.mfa_generation,
      COALESCE((SELECT json_agg(json_build_array(r.id,r.policy_generation::text) ORDER BY r.id)::text FROM public.platform_administrator_role ar JOIN public.platform_role r ON r.id=ar.role_id WHERE ar.user_id=u.id),'[]') AS roles
      FROM public.platform_administrator a JOIN public."user" u ON u.id=a.user_id WHERE u.id=$1`, [id]);
    const authArgs = [id, sessionId, state.rows[0].grant_id, state.rows[0].mfa_generation, state.rows[0].roles];
    assert.equal(BigInt((await control.query('SELECT public.platform_company_total($1,$2,$3,$4,$5) AS total', authArgs)).rows[0].total), beforeTotal + 4n);
    // A nova função deve constar da allowlist sem bloquear rotas administrativas existentes.
    for(let i=0;i<8;i++){
      const admitted=await control.query('SELECT public.platform_ai_admit($1,$2,$3,$4,$5) AS remaining',authArgs);
      assert.equal(admitted.rows[0].remaining,39-i);
    }
    await assert.rejects(control.query('SELECT public.platform_ai_admit($1,$2,$3,$4,$5)',authArgs),error=>error.code==='P7001');
    await assert.rejects(control.query('SELECT * FROM public.platform_ai_usage'),error=>error.code==='42501');
    const counts=await admin.query("SELECT calls FROM public.platform_ai_usage WHERE actor=$1 AND window_kind='10m'",[id]);
    assert.equal(counts.rows[0].calls,8);
    assert.equal((await first.call('/api/platform/companies')).status,200);
    await admin.query('GRANT SELECT ON public."user" TO planora_control');
    try {
      await assert.rejects(control.query('SELECT public.platform_company_total($1,$2,$3,$4,$5)', authArgs), error => error.code === '42501');
    } finally { await admin.query('REVOKE SELECT ON public."user" FROM planora_control'); }
    await admin.query('GRANT SELECT (id) ON public."user" TO planora_control');
    try {
      await assert.rejects(control.query('SELECT public.platform_company_total($1,$2,$3,$4,$5)', authArgs), error => error.code === '42501');
    } finally { await admin.query('REVOKE SELECT (id) ON public."user" FROM planora_control'); }
    for (const statement of [
      ['DELETE FROM public.session WHERE id=$1', [sessionId]],
      ['UPDATE public.platform_administrator SET enabled=false WHERE user_id=$1', [id]],
      ['UPDATE public."user" SET "twoFactorEnabled"=false WHERE id=$1', [id]],
      ['SELECT id FROM public.platform_role WHERE id=$1 FOR UPDATE', ['platform_admin']],
    ]) {
      await admin.query('BEGIN');
      try {
        await admin.query(statement[0], statement[1]);
        await assert.rejects(control.query('SELECT public.platform_company_total($1,$2,$3,$4,$5)', authArgs), error => error.code === '55P03');
      } finally { await admin.query('ROLLBACK'); }
    }
    const accessAudit = await admin.query('SELECT event FROM public.platform_company_access_audit WHERE actor_user_id=$1', [id]);
    assert.ok(accessAudit.rows.some(row => row.event === 'company_directory_viewed'));
    assert.ok(accessAudit.rows.some(row => row.event === 'company_metrics_viewed'));
    const rolesResponse = await first.call('/api/platform/roles');
    assert.equal(rolesResponse.status, 200);
    const roles = (await rolesResponse.json()).roles;
    assert.ok(roles.some(role => role.id === 'platform_admin' && role.permissions.some(permission => permission.code === 'platform.access.read')));
    assert.ok(roles.some(role => role.id === 'root_recovery' && role.recoveryOnly === true && role.permissions.length === 0));
    const catalogResponse = await first.call('/api/platform/ecosystems');
    assert.equal(catalogResponse.status, 200);
    const catalog = await catalogResponse.json();
    assert.deepEqual(catalog.ecosystems.map(item => item.name), ['Planora Food','Planora Beauty','Planora Retail','Planora Imob','Planora Services']);
    assert.ok(catalog.ecosystems[0].segments.some(segment => segment.name === 'Pizzarias'));
    assert.ok(Array.isArray(catalog.ecosystems[0].modules));
    assert.ok(catalog.ecosystems[0].modules.some(module => module.name === 'PDV'));
    assert.ok(catalog.ecosystems[1].modules.some(module => module.name === 'Agendamentos'));
    const privileges = await client.query("SELECT has_table_privilege(current_user, 'public.platform_ecosystem', 'SELECT') AS can_read, has_table_privilege(current_user, 'public.platform_ecosystem', 'INSERT') AS can_insert, has_table_privilege(current_user, 'public.platform_segment', 'UPDATE') AS can_update, has_table_privilege(current_user, 'public.platform_module', 'INSERT') AS can_insert_module, has_table_privilege(current_user, 'public.platform_ecosystem_module', 'UPDATE') AS can_update_binding");
    assert.deepEqual(privileges.rows[0], { can_read: true, can_insert: false, can_update: false, can_insert_module: false, can_update_binding: false });
    const grantRights = await client.query("SELECT has_table_privilege(current_user, 'public.platform_administrator_role', 'SELECT') AS can_read, has_table_privilege(current_user, 'public.platform_administrator_role', 'INSERT') AS can_grant, has_table_privilege(current_user, 'public.platform_access_audit', 'DELETE') AS can_erase");
    assert.deepEqual(grantRights.rows[0], { can_read:true, can_grant:false, can_erase:false });
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id, 'platform_admin']);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    const policyTransaction = new pg.Client({ connectionString: migrationUrl });
    await policyTransaction.connect();
    try {
      await policyTransaction.query('BEGIN');
      await policyTransaction.query('INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ($1,$2)', [testRole,'platform.catalog.read']);
      await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)', [id,testRole]);
      assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
      assert.equal((await first.call('/api/platform/access')).status, 200);
      assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
      await policyTransaction.query('COMMIT');
      assert.equal((await first.call('/api/platform/access')).status, 428);
    } finally {
      await policyTransaction.query('ROLLBACK').catch(()=>{});
      await policyTransaction.end();
      await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id,testRole]);
      await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1 AND permission_code=$2', [testRole,'platform.catalog.read']);
      await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id,'platform_admin']);
    }
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('UPDATE public.platform_role SET recovery_only=true WHERE id=$1', [testRole]);
    const policyAudit = await admin.query("SELECT details FROM public.platform_access_audit WHERE role_id=$1 AND subject_user_id IS NULL AND event='role_policy_changed' ORDER BY occurred_at DESC LIMIT 1", [testRole]);
    assert.deepEqual(policyAudit.rows[0].details, { old_recovery_only:false, new_recovery_only:true });
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    const policyToggle = new pg.Client({ connectionString: migrationUrl });
    await policyToggle.connect();
    try {
      await policyToggle.query('BEGIN');
      await policyToggle.query('UPDATE public.platform_role SET recovery_only=false WHERE id=$1', [testRole]);
      await admin.query('INSERT INTO public.platform_administrator_role (user_id,role_id) VALUES ($1,$2)', [id,testRole]);
      assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
      assert.equal((await first.call('/api/platform/access')).status, 200);
      await policyToggle.query('COMMIT');
      assert.equal((await first.call('/api/platform/access')).status, 428);
    } finally {
      await policyToggle.query('ROLLBACK').catch(()=>{});
      await policyToggle.end();
      await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id,testRole]);
      await admin.query('UPDATE public.platform_role SET recovery_only=false WHERE id=$1', [testRole]);
    }
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id, 'platform_admin']);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1,$2)', [id, testRole]);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 200);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    assert.equal((await first.call('/api/platform/roles')).status, 403);
    assert.equal((await first.call('/api/platform/companies')).status, 403);
    await admin.query('UPDATE public.platform_role SET recovery_only=true WHERE id=$1', [testRole]);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    await admin.query('UPDATE public.platform_role SET recovery_only=false WHERE id=$1', [testRole]);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ($1,$2)', [testRole,'platform.catalog.read']);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 428);
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1 AND permission_code=$2', [testRole,'platform.overview.read']);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    assert.equal((await first.call('/api/platform/access')).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 200);
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1 AND permission_code=$2', [testRole,'platform.catalog.read']);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    await admin.query('INSERT INTO public.platform_role_permission (role_id, permission_code) VALUES ($1,$2)', [testRole,'platform.access.read']);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    assert.equal((await first.call('/api/platform/access')).status, 200);
    assert.equal((await first.call('/api/platform/roles')).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1 AND permission_code=$2', [testRole,'platform.access.read']);
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id, testRole]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1,$2)', [id, 'root_recovery']);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    await admin.query('DELETE FROM public.platform_administrator_role WHERE user_id=$1 AND role_id=$2', [id, 'root_recovery']);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1,$2)', [id, 'platform_admin']);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id=$1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    const audit = await admin.query('SELECT event FROM public.platform_access_audit WHERE subject_user_id=$1', [id]);
    assert.ok(audit.rows.some(row=>row.event === 'administrator_added'));
    assert.ok(audit.rows.some(row=>row.event === 'role_removed'));
    assert.ok(audit.rows.some(row=>row.event === 'role_added'));
    const proof = first.cookies.get('planora_platform_mfa_v2');
    assert.ok(proof);
    const dot = proof.indexOf('.') + 1;
    first.cookies.set('planora_platform_mfa_v2', proof.slice(0, dot) + (proof[dot] === 'A' ? 'B' : 'A') + proof.slice(dot + 1));
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    first.cookies.set('planora_platform_mfa_v2', proof);
    await identityPool.query('DELETE FROM public."rateLimit"');
    response = await second.call('/api/auth/sign-in/email', { email, password });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).twoFactorRedirect, true);
    const verifiedLogin=await second.call('/api/auth/two-factor/verify-totp', { code: totp(setup.totpURI) });
    assert.equal(verifiedLogin.status, 200); assert.equal(Object.hasOwn(await verifiedLogin.json(),'token'),false);
    second.cookies.set('planora_platform_mfa_v2', proof);
    response = await second.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_REQUIRED');
    assert.equal((await second.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    assert.equal((await second.call('/api/platform/overview')).status, 200);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id = $1', [id]);
    for (let i=0; i<8; i++) assert.equal((await first.call('/api/platform/verify-mfa', { code: badCode })).status, 401);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 429);
    const original = (await admin.query('SELECT id, secret, "backupCodes" FROM public."twoFactor" WHERE "userId" = $1', [id])).rows[0];
    await assert.rejects(admin.query('UPDATE public."twoFactor" SET secret = secret || $2 WHERE "userId" = $1', [id, 'changed']), /immutable/);
    await admin.query('DELETE FROM public."twoFactor" WHERE "userId" = $1', [id]);
    response = await first.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_SETUP_REQUIRED');
    await admin.query('INSERT INTO public."twoFactor" (id, secret, "backupCodes", "userId", verified) VALUES ($1,$2,$3,$4,true)', [original.id, original.secret, original.backupCodes, id]);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id = $1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('UPDATE public."user" SET "twoFactorEnabled" = false WHERE id = $1', [id]);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('UPDATE public."user" SET "twoFactorEnabled" = true WHERE id = $1', [id]);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id = $1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('UPDATE public.platform_administrator SET enabled = false WHERE user_id = $1', [id]);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: '123456' })).status, 403);
    assert.equal((await first.call('/api/auth/two-factor/enable', { password })).status, 403);
    await admin.query('UPDATE public.platform_administrator SET enabled = true WHERE user_id = $1', [id]);
    response = await first.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_REQUIRED');
    await admin.query('DELETE FROM public.platform_mfa_attempt WHERE user_id = $1', [id]);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    await admin.query('DELETE FROM public.platform_administrator WHERE user_id = $1', [id]);
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [id]);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [id, 'platform_admin']);
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    assert.equal((await first.call('/api/auth/sign-out', {})).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 401);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 401);
    assert.equal((await first.call('/api/platform/companies')).status, 401);

    await identityPool.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [otherId, 'Outro teste', otherEmail]);
    await identityPool.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), otherId, 'credential', otherId, await hashPassword(password)]);
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [otherId]);
    await admin.query('INSERT INTO public.platform_administrator_role (user_id, role_id) VALUES ($1, $2)', [otherId, 'platform_admin']);
    const third = browser();
    assert.equal((await third.call('/api/auth/sign-in/email', { email: otherEmail, password })).status, 200);
    for (let i = 0; i < 9; i++) {
      const attempt = await third.call('/api/auth/two-factor/enable', { password: 'senha-incorreta' }, 'http://127.0.0.1:5173', { 'x-forwarded-for': `198.51.100.${i + 1}`, 'x-planora-peer-ip': `198.51.100.${i + 1}` });
      assert.notEqual(attempt.status, 200);
      if (i === 8) assert.equal(attempt.status, 429);
    }
    const attempts = await admin.query('SELECT attempts FROM public.platform_mfa_attempt WHERE user_id = $1', [otherId]);
    assert.equal(attempts.rows[0].attempts, 9);
    const spoofed = await identityPool.query('SELECT 1 FROM public."rateLimit" WHERE key LIKE $1', ['%198.51.100.%']);
    assert.equal(spoofed.rowCount, 0);
  } finally {
    child.kill();
    await admin.query('DELETE FROM public.tenant WHERE id=$1', [tenantId]);
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1 AND permission_code=$2', [testRole,'platform.catalog.read']);
    await identityPool.query('DELETE FROM public."user" WHERE id = ANY($1::text[])', [[id, otherId]]);
    await admin.query('DELETE FROM public.platform_role_permission WHERE role_id=$1', [testRole]);
    await admin.query('DELETE FROM public.platform_role WHERE id=$1', [testRole]);
    await admin.query('DELETE FROM public.platform_access_audit WHERE subject_user_id = ANY($1::text[]) OR role_id=$2', [[id, otherId], testRole]);
    await admin.query('DELETE FROM public.platform_company_access_audit WHERE actor_user_id = ANY($1::text[])', [[id, otherId]]);
    await client.end(); await admin.end(); await control.end();
  }
});
