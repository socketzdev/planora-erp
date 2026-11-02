import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authOriginPolicy, createAuth } from '../dist/auth/auth.js';

test('origem HTTPS exige cookies Secure mesmo sem modo de produção', () => {
  assert.deepEqual(authOriginPolicy('https://app.example.test', 'https://app.example.test', false), { secure: true });
});
test('HTTP é permitido somente para desenvolvimento no computador local', () => {
  assert.equal(authOriginPolicy('http://api.example.test', 'http://app.example.test', false), null);
  assert.equal(authOriginPolicy('http://127.0.0.1:3000', 'http://localhost:5173', true), null);
  assert.deepEqual(authOriginPolicy('http://127.0.0.1:3000', 'http://127.0.0.1:5173', false), { secure: false });
  assert.equal(authOriginPolicy('https://api.example.test', 'https://app.example.test', false), null);
});

test('produção não inicia autenticação sem proxy confiável explícito', () => {
  const original = { ...process.env };
  Object.assign(process.env, { NODE_ENV:'production', BETTER_AUTH_URL:'https://app.example.test', WEB_ORIGIN:'https://app.example.test', BETTER_AUTH_SECRET:'test-only-secret-at-least-thirty-two-characters' });
  delete process.env.PLANORA_TRUSTED_PROXY_IP;
  try { assert.ok(createAuth('postgresql://test:test@127.0.0.1:1/test') === null); }
  finally { process.env = original; }
});
