import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { verifyPassword } from 'better-auth/crypto';
import { createInvitation, getInvitation, acceptInvitation } from '../../dist/auth/invitations.js';

const url = process.env.TEST_IDENTITY_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL deve apontar para planora_test local.');
const parsed = new URL(url);
if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || parsed.pathname !== '/planora_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) || parsed.username !== 'planora_identity' || parsed.search || parsed.hash) throw new Error('TEST_DATABASE_URL deve apontar para planora_test local com o papel restrito.');
const pool = new pg.Pool({ connectionString: url });
test('convite vincula e-mail e só pode ser consumido uma vez sob concorrência', async () => {
  const email = `${randomUUID()}@example.invalid`;
  const token = await createInvitation(pool, email, new Date(Date.now() + 60000));
  assert.equal((await getInvitation(pool, token))?.email, email);
  assert.equal(await getInvitation(pool, 'invalid'), null);
  const results = await Promise.allSettled([acceptInvitation(pool, token, 'Pessoa Exemplo', 'senha1234'), acceptInvitation(pool, token, 'Pessoa Exemplo', 'senha1234')]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  assert.equal(await getInvitation(pool, token), null);
  const record = await pool.query('SELECT u.email, u."emailVerified", a.password FROM public."user" u JOIN public.account a ON a."userId" = u.id WHERE u.email = $1', [email]);
  assert.equal(record.rowCount, 1);
  assert.equal(record.rows[0].email, email);
  assert.equal(record.rows[0].emailVerified, true);
  assert.equal(await verifyPassword({ hash: record.rows[0].password, password: 'senha1234' }), true);
  await assert.rejects(acceptInvitation(pool, token, 'Pessoa Exemplo', 'senha1234'));
});
test('token ausente ou adulterado não revela dados nem cria conta', async () => {
  for (const token of ['', 'invalid', 'A'.repeat(43)]) {
    assert.equal(await getInvitation(pool, token), null);
    await assert.rejects(acceptInvitation(pool, token, 'Pessoa Exemplo', 'senha1234'), /Convite inválido/);
  }
});
test('convite expirado não pode criar conta', async () => {
  const email = `${randomUUID()}@example.invalid`;
  const token = await createInvitation(pool, email, new Date(Date.now() - 1000));
  assert.equal(await getInvitation(pool, token), null);
  await assert.rejects(acceptInvitation(pool, token, 'Pessoa Exemplo', 'senha1234'));
});
test('convite para e-mail já cadastrado não altera a conta nem consome o convite', async () => {
  const email = `${randomUUID()}@example.invalid`;
  const first = await createInvitation(pool, email, new Date(Date.now() + 60000));
  await acceptInvitation(pool, first, 'Pessoa Original', 'senha1234');
  const second = await createInvitation(pool, email, new Date(Date.now() + 60000));
  await assert.rejects(acceptInvitation(pool, second, 'Tentativa', 'outra1234'));
  assert.equal((await getInvitation(pool, second))?.email, email);
  const result = await pool.query('SELECT u.name, a.password FROM public."user" u JOIN public.account a ON a."userId" = u.id WHERE u.email = $1', [email]);
  assert.equal(result.rowCount, 1);
  assert.equal(result.rows[0].name, 'Pessoa Original');
  assert.equal(await verifyPassword({ hash: result.rows[0].password, password: 'senha1234' }), true);
});
test.after(async () => { await pool.end(); });
