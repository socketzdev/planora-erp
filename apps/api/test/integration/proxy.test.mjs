import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const databaseUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
for (const [value, user] of [[databaseUrl, 'planora_runtime'], [migrationUrl, 'planora_migration']]) {
  const parsed = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1','localhost','[::1]'].includes(parsed.hostname) || parsed.username !== user || parsed.search || parsed.hash) throw new Error('Teste exige banco local isolado planora_test.');
}
function throughProxy(address, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    const req = request({ hostname:'127.0.0.1', port:19888, path, localAddress:address, method:body === undefined ? 'GET' : 'POST', headers:{ origin:'http://127.0.0.1:19888', 'content-type':'application/json', 'x-planora-client-ip':'203.0.113.99', ...(payload ? {'content-length':Buffer.byteLength(payload)} : {}) } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject); req.end(payload);
  });
}

test('proxy sobrescreve cabeçalho forjado e separa limites de clientes', async () => {
  const client = new pg.Client({ connectionString: process.env.TEST_IDENTITY_DATABASE_URL });
  const admin = new pg.Client({ connectionString: migrationUrl });
  await client.connect(); await admin.connect();
  const env = { ...process.env, PORT:'19887', DATABASE_URL:databaseUrl, BETTER_AUTH_URL:'http://127.0.0.1:19887', WEB_ORIGIN:'http://127.0.0.1:19888', BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters', PLANORA_TRUSTED_PROXY_IP:'127.0.0.1' };
  const api = spawn(process.execPath, ['dist/main.js'], { env, stdio:'ignore' });
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '19888', '--strictPort'], { cwd:'../web', env:{ ...env, PLANORA_API_PROXY_TARGET:'http://127.0.0.1:19887' }, stdio:'ignore' });
  const keys = ['127.0.0.2', '127.0.0.3'].map(value => createHash('sha256').update(value).digest('hex'));
  try {
    await client.query('DELETE FROM public."rateLimit" WHERE key LIKE $1 OR key LIKE $2 OR key LIKE $3', ['%127.0.0.2%', '%127.0.0.3%', '%203.0.113.99%']);
    await admin.query('DELETE FROM public.planora_invitation_rate WHERE key = ANY($1::text[])', [keys]);
    for (let i=0; i<100; i++) { if (api.exitCode !== null || vite.exitCode !== null) throw new Error('Servidor de teste não iniciou'); try { const result = await fetch('http://127.0.0.1:19888/api/auth/capabilities'); if (result.ok) break; } catch {} await delay(100); }
    for (const address of ['127.0.0.2', '127.0.0.3']) assert.notEqual(await throughProxy(address, '/api/auth/sign-in/email', { email:'nao-existe@example.test', password:'nao-existe' }), 429);
    const rows = await client.query('SELECT key FROM public."rateLimit" WHERE key LIKE $1 OR key LIKE $2 OR key LIKE $3', ['%127.0.0.2%', '%127.0.0.3%', '%203.0.113.99%']);
    assert.ok(rows.rows.some(row => row.key.includes('127.0.0.2')));
    assert.ok(rows.rows.some(row => row.key.includes('127.0.0.3')));
    assert.ok(rows.rows.every(row => !row.key.includes('203.0.113.99')));
    for (let i=0; i<20; i++) assert.equal(await throughProxy('127.0.0.2', '/api/invitations/invalido'), 404);
    assert.equal(await throughProxy('127.0.0.2', '/api/invitations/invalido'), 429);
    assert.equal(await throughProxy('127.0.0.3', '/api/invitations/invalido'), 404);
  } finally {
    api.kill(); vite.kill();
    await client.query('DELETE FROM public."rateLimit" WHERE key LIKE $1 OR key LIKE $2 OR key LIKE $3', ['%127.0.0.2%', '%127.0.0.3%', '%203.0.113.99%']);
    await admin.query('DELETE FROM public.planora_invitation_rate WHERE key = ANY($1::text[])', [keys]);
    await client.end(); await admin.end();
  }
});
