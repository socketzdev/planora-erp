import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createCompanyWriteProof } from '../dist/platform/company-write-proof.js';

const access = () => ({ actor: randomUUID(), session: randomUUID(), grantId: randomUUID(), mfaGeneration: randomUUID(), roleState: '[["platform_admin","generation"]]' });

test('assina operação, sessão e conteúdo sem expor a chave', () => {
  const secret = randomBytes(32).toString('base64url');
  const payload = JSON.stringify({ name:'Empresa de teste', email:'empresa@example.test' });
  const context = access(); const key = randomUUID(); const keyId = randomUUID();
  const proof = createCompanyWriteProof(context, payload, key, keyId, secret);
  assert.ok(proof);
  const data = JSON.parse(proof.assertion);
  assert.equal(data.action, 'company.create');
  assert.equal(data.actor, context.actor);
  assert.equal(data.session, context.session);
  assert.equal(data.grant, context.grantId);
  assert.equal(data.mfa, context.mfaGeneration);
  assert.equal(data.roles, context.roleState);
  assert.equal(data.key, key);
  assert.equal(data.keyId, keyId);
  assert.equal(data.payloadHash, createHash('sha256').update(payload).digest('hex'));
  assert.match(data.nonce, /^[0-9a-f-]{36}$/);
  assert.ok(Math.abs(Date.now() - data.issuedAt) < 10000);
  assert.equal(proof.signature, createHmac('sha256', Buffer.from(secret, 'base64url')).update(proof.assertion).digest('hex'));
  assert.equal(proof.assertion.includes(secret), false);
});

test('falha fechada sem chave forte e canônica', () => {
  for (const secret of [undefined, '', 'curta', 'a'.repeat(43), randomBytes(31).toString('base64url'), randomBytes(32).toString('base64')]) {
    assert.equal(createCompanyWriteProof(access(), '{}', randomUUID(), randomUUID(), secret), null);
  }
});

test('vincula a prova ao tipo de operação solicitado', () => {
  const secret = randomBytes(32).toString('base64url');
  for (const action of ['company.details', 'company.update']) {
    const proof = createCompanyWriteProof(access(), '{}', randomUUID(), randomUUID(), secret, action);
    assert.equal(JSON.parse(proof.assertion).action, action);
    assert.equal(proof.signature, createHmac('sha256', Buffer.from(secret, 'base64url')).update(proof.assertion).digest('hex'));
  }
});
