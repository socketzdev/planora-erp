import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[databaseUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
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
  const id = randomUUID(); const email = `mfa-${id}@example.test`; const otherId = randomUUID(); const otherEmail = `mfa-${otherId}@example.test`; const password = 'Teste-seguro-35917';
  await client.connect(); await admin.connect();
  const env = { ...process.env, PORT: '19885', DATABASE_URL: databaseUrl, BETTER_AUTH_URL: 'http://127.0.0.1:19885', WEB_ORIGIN: 'http://127.0.0.1:5173', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters', PLATFORM_MFA_SECRET: 'different-test-only-platform-secret-at-least-32-bytes' };
  delete env.SMTP_HOST; delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  const first = browser(); const second = browser();
  try {
    await client.query('DELETE FROM public."rateLimit"');
    await client.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [id, 'Teste', email]);
    await client.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), id, 'credential', id, await hashPassword(password)]);
    for (let i = 0; i < 80; i++) { if (child.exitCode !== null) throw new Error('API não iniciou'); try { await first.call('/health'); break; } catch { await delay(100); } }
    assert.equal((await first.call('/api/platform/ecosystems')).status, 401);
    assert.equal((await first.call('/api/auth/sign-in/email', { padding: 'x'.repeat(20000) })).status, 413);
    assert.equal(await chunkedOversize(), 413);
    assert.equal((await first.call('/api/auth/sign-in/email', { email, password })).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 403);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 403);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: '123456' })).status, 403);
    assert.equal((await first.call('/api/auth/two-factor/enable', { password })).status, 403);
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [id]);
    let response = await first.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_SETUP_REQUIRED');
    assert.equal((await first.call('/api/platform/ecosystems')).status, 428);
    assert.equal((await first.call('/api/auth/two-factor/enable', { password }, 'https://evil.example')).status, 403);
    response = await first.call('/api/auth/two-factor/enable', { password, method: 'totp' });
    assert.equal(response.status, 200);
    const setup = await response.json();
    assert.ok(setup.totpURI);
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
    const proofHeader = response.headers.getSetCookie().find(header => header.startsWith('planora_platform_mfa='));
    assert.match(proofHeader, /HttpOnly/i);
    assert.match(proofHeader, /SameSite=Strict/i);
    assert.match(proofHeader, /Max-Age=900/i);
    assert.equal((await first.call('/api/auth/two-factor/disable', { password })).status, 404);
    response = await first.call('/api/platform/overview');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).code, 'READY');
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
    const proof = first.cookies.get('planora_platform_mfa');
    assert.ok(proof);
    const dot = proof.indexOf('.') + 1;
    first.cookies.set('planora_platform_mfa', proof.slice(0, dot) + (proof[dot] === 'A' ? 'B' : 'A') + proof.slice(dot + 1));
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    first.cookies.set('planora_platform_mfa', proof);
    await client.query('DELETE FROM public."rateLimit"');
    response = await second.call('/api/auth/sign-in/email', { email, password });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).twoFactorRedirect, true);
    assert.equal((await second.call('/api/auth/two-factor/verify-totp', { code: totp(setup.totpURI) })).status, 200);
    second.cookies.set('planora_platform_mfa', proof);
    response = await second.call('/api/platform/overview');
    assert.equal(response.status, 428);
    assert.equal((await response.json()).code, 'MFA_REQUIRED');
    assert.equal((await second.call('/api/platform/verify-mfa', { code: totp(setup.totpURI) })).status, 200);
    assert.equal((await second.call('/api/platform/overview')).status, 200);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: badCode })).status, 401);
    assert.equal((await first.call('/api/platform/verify-mfa', { code: badCode })).status, 401);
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
    assert.equal((await first.call('/api/platform/overview')).status, 428);
    assert.equal((await first.call('/api/auth/sign-out', {})).status, 200);
    assert.equal((await first.call('/api/platform/overview')).status, 401);
    assert.equal((await first.call('/api/platform/ecosystems')).status, 401);

    await client.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [otherId, 'Outro teste', otherEmail]);
    await client.query('INSERT INTO public.account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [randomUUID(), otherId, 'credential', otherId, await hashPassword(password)]);
    await admin.query('INSERT INTO public.platform_administrator (user_id) VALUES ($1)', [otherId]);
    const third = browser();
    assert.equal((await third.call('/api/auth/sign-in/email', { email: otherEmail, password })).status, 200);
    for (let i = 0; i < 9; i++) {
      const attempt = await third.call('/api/auth/two-factor/enable', { password: 'senha-incorreta' }, 'http://127.0.0.1:5173', { 'x-forwarded-for': `198.51.100.${i + 1}`, 'x-planora-peer-ip': `198.51.100.${i + 1}` });
      assert.notEqual(attempt.status, 200);
      if (i === 8) assert.equal(attempt.status, 429);
    }
    const attempts = await admin.query('SELECT attempts FROM public.platform_mfa_attempt WHERE user_id = $1', [otherId]);
    assert.equal(attempts.rows[0].attempts, 9);
    const spoofed = await client.query('SELECT 1 FROM public."rateLimit" WHERE key LIKE $1', ['%198.51.100.%']);
    assert.equal(spoofed.rowCount, 0);
  } finally {
    child.kill();
    await client.query('DELETE FROM public."user" WHERE id = ANY($1::text[])', [[id, otherId]]);
    await client.end(); await admin.end();
  }
});
