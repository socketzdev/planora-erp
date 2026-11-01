import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const runtimeUrl = process.env.TEST_DATABASE_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
if (!runtimeUrl || !migrationUrl) throw new Error('Defina TEST_DATABASE_URL e TEST_MIGRATION_DATABASE_URL para um banco isolado planora_test.');
const runtime = new URL(runtimeUrl);
const migration = new URL(migrationUrl);
for (const url of [runtime, migration]) {
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.search || url.hash) {
    throw new Error('Os testes exigem PostgreSQL local, sem parâmetros adicionais, no banco isolado planora_test.');
  }
}
if (runtime.hostname !== migration.hostname || (runtime.port || '5432') !== (migration.port || '5432') || runtime.username !== 'planora_runtime' || migration.username !== 'planora_migration') {
  throw new Error('As URLs de teste devem apontar à mesma instância local com os papéis separados planora_runtime e planora_migration.');
}

test('migração é reaplicável e runtime lê sem privilégios de criação ou bypass', async () => {
  for (let i = 0; i < 2; i++) {
    const run = spawnSync(process.execPath, ['dist/database/migrate.js'], { env: { ...process.env, MIGRATION_DATABASE_URL: migrationUrl }, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
  }
  const client = new pg.Client({ connectionString: runtimeUrl });
  await client.connect();
  try {
    const identity = await client.query('SELECT current_user, current_database()');
    assert.equal(identity.rows[0].current_database, 'planora_test');
    assert.equal(identity.rows[0].current_user, 'planora_runtime');
    const result = await client.query('SELECT version FROM public.foundation_version WHERE id = 1');
    assert.equal(result.rows[0].version, 1);
    const defaults = await client.query(`SELECT count(*)::int AS grants FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a WHERE d.defaclrole = (SELECT oid FROM pg_roles WHERE rolname = 'planora_migration') AND d.defaclobjtype = 'r' AND a.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'planora_runtime') AND a.privilege_type = 'SELECT'`);
    assert.equal(defaults.rows[0].grants, 0, 'runtime não deve receber SELECT automaticamente em novas tabelas');
    const privileges = await client.query("SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS can_create, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user");
    assert.deepEqual(privileges.rows[0], { can_create: false, rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false });
  } finally { await client.end(); }
});

test('readiness consulta PostgreSQL com credenciais de runtime', async () => {
  const child = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '19878', DATABASE_URL: runtimeUrl }, stdio: 'ignore' });
  try {
    let response;
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw new Error('API encerrou antes de iniciar');
      try { response = await fetch('http://127.0.0.1:19878/ready'); break; } catch { await delay(100); }
    }
    assert.ok(response, 'API não iniciou');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally { child.kill(); }
});
