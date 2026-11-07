import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { verifyPassword } from 'better-auth/crypto';
import { createLocalAdministrator, validLocalAdministratorDatabase } from '../../dist/auth/local-admin.js';

const runtimeUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_MIGRATION_DATABASE_URL;
const runtime = new URL(runtimeUrl);
const owner = new URL(ownerUrl);
if (!['127.0.0.1','localhost','[::1]'].includes(runtime.hostname) || runtime.pathname !== '/planora_test' || runtime.username !== 'planora_runtime' || runtime.search || runtime.hash || owner.hostname !== runtime.hostname || owner.port !== runtime.port || owner.pathname !== '/planora_test' || owner.username !== 'planora_migration' || owner.search || owner.hash) throw new Error('Teste exige banco local isolado planora_test.');

test('bootstrap local cria administrador e senha reais sem alterar contas existentes', async () => {
  const client = new pg.Client({ connectionString: runtimeUrl }); const admin = new pg.Client({ connectionString: ownerUrl }); await client.connect(); await admin.connect();
  let subjectId = '';
  const email = `local-${randomUUID()}@example.test`; const legacyEmail = `legacy-${randomUUID()}@example.test`; const invalidEmail = `bad-${randomUUID()}..name@example.test`; const password = 'Senha-de-teste-9471';
  try {
    assert.equal(validLocalAdministratorDatabase(ownerUrl, 'test'), true);
    assert.equal(validLocalAdministratorDatabase(ownerUrl, 'production'), false);
    for (const mode of ['', 'prod', 'staging', 'Production']) assert.equal(validLocalAdministratorDatabase('postgresql://planora_migration:x@127.0.0.1/planora_dev', mode), false);
    assert.equal(validLocalAdministratorDatabase('postgresql://planora_migration:x@remote.example/planora_dev', 'development'), false);
    assert.equal(validLocalAdministratorDatabase('postgresql://planora_migration:x@127.0.0.1/planora_test', 'development'), false);
    await assert.rejects(createLocalAdministrator(ownerUrl, { name:'Pessoa inválida', email:invalidEmail, password }, 'test'));
    await createLocalAdministrator(ownerUrl, { name:'Pessoa de teste', email, password }, 'test');
    const result = await client.query('SELECT u.id,u.name,a.password,p.enabled FROM public."user" u JOIN public.account a ON a."userId"=u.id JOIN public.platform_administrator p ON p.user_id=u.id WHERE u.email=$1', [email]);
    assert.equal(result.rowCount, 1); assert.equal(result.rows[0].name, 'Pessoa de teste'); assert.equal(result.rows[0].enabled, true);
    subjectId = result.rows[0].id;
    const assignment = await client.query('SELECT role_id FROM public.platform_administrator_role WHERE user_id=$1', [subjectId]);
    assert.deepEqual(assignment.rows.map(row=>row.role_id), ['platform_admin']);
    const audit = await admin.query('SELECT event,reason FROM public.platform_access_audit WHERE subject_user_id=$1', [subjectId]);
    assert.ok(audit.rows.some(row=>row.event === 'administrator_added' && row.reason === 'Bootstrap local de desenvolvimento'));
    assert.ok(audit.rows.some(row=>row.event === 'role_added' && row.reason === 'Bootstrap local de desenvolvimento'));
    assert.equal(await verifyPassword({ hash: result.rows[0].password, password }), true);
    await assert.rejects(createLocalAdministrator(ownerUrl, { name:'Outra pessoa', email, password:'Outra-senha-123' }, 'test'));
    const unchanged = await client.query('SELECT u.name,a.password FROM public."user" u JOIN public.account a ON a."userId"=u.id WHERE u.email=$1', [email]);
    assert.equal(unchanged.rowCount, 1); assert.equal(unchanged.rows[0].name, 'Pessoa de teste');
    assert.equal(await verifyPassword({ hash: unchanged.rows[0].password, password }), true);
    await client.query('INSERT INTO public."user" (id,name,email,"emailVerified") VALUES ($1,$2,$3,true)', [randomUUID(), 'Conta anterior', legacyEmail.toUpperCase()]);
    await assert.rejects(createLocalAdministrator(ownerUrl, { name:'Nova pessoa', email:legacyEmail, password }, 'test'));
    const legacy = await client.query('SELECT count(*)::int AS total FROM public."user" WHERE lower(email)=$1', [legacyEmail]);
    assert.equal(legacy.rows[0].total, 1);
  } finally { await client.query('DELETE FROM public."user" WHERE lower(email)=ANY($1::text[])', [[email, legacyEmail, invalidEmail]]); if (subjectId) await admin.query('DELETE FROM public.platform_access_audit WHERE subject_user_id=$1', [subjectId]); await client.end(); await admin.end(); }
});
