import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { authOriginPolicy, createAuth } from '../dist/auth/auth.js';
import { controlDatabaseUrlAllowed } from '../dist/platform/control-database.js';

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

test('conexão administrativa usa papel distinto no mesmo banco e mesmas opções', () => {
  const runtime = 'postgresql://planora_runtime:senha@127.0.0.1:5432/planora_test?sslmode=require';
  assert.equal(controlDatabaseUrlAllowed(runtime, 'postgresql://planora_control:outra@127.0.0.1:5432/planora_test?sslmode=require'), true);
  assert.equal(controlDatabaseUrlAllowed(runtime,
    'postgresql://planora_control:outra@127.0.0.1:5432/planora_test?sslmode=require',
    'postgresql://planora_identity:identidade@127.0.0.1:5432/planora_test?sslmode=require'), true);
  assert.equal(controlDatabaseUrlAllowed(runtime,
    'postgresql://planora_control:outra@127.0.0.1:5432/planora_test?sslmode=require',
    'postgresql://planora_identity:outra@127.0.0.1:5432/planora_test?sslmode=require'), false);
  assert.equal(controlDatabaseUrlAllowed(runtime,
    'postgresql://planora_control:o%75tra@127.0.0.1:5432/planora_test?sslmode=require',
    'postgresql://planora_identity:outra@127.0.0.1:5432/planora_test?sslmode=require'), false);
  // A leaked runtime password must not also unlock the control-plane role.
  assert.equal(controlDatabaseUrlAllowed(runtime, 'postgresql://planora_control:senha@127.0.0.1:5432/planora_test?sslmode=require'), false);
  assert.equal(controlDatabaseUrlAllowed(runtime, 'postgresql://planora_control:s%65nha@127.0.0.1:5432/planora_test?sslmode=require'), false);
  assert.equal(controlDatabaseUrlAllowed(runtime, 'postgresql://planora_control@127.0.0.1:5432/planora_test?sslmode=require'), false);
  assert.equal(controlDatabaseUrlAllowed('postgresql://planora_runtime@127.0.0.1:5432/planora_test?sslmode=require', 'postgresql://planora_control:outra@127.0.0.1:5432/planora_test?sslmode=require'), false);
  for (const invalid of ['postgresql://planora_runtime:senha@127.0.0.1:5432/planora_test?sslmode=require', 'postgresql://planora_control:senha@remote.example:5432/planora_test?sslmode=require', 'postgresql://planora_control:senha@127.0.0.1:5432/outro?sslmode=require', 'postgresql://planora_control:senha@127.0.0.1:5432/planora_test']) assert.equal(controlDatabaseUrlAllowed(runtime, invalid), false);
  assert.equal(controlDatabaseUrlAllowed('postgresql://planora_runtime:senha@127.0.0.1:5432/planora_test?user=planora_migration', 'postgresql://planora_control:senha@127.0.0.1:5432/planora_test?user=planora_migration'), false);
});

test('produção recusa inicialização com senha administrativa reaproveitada', () => {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '19876',
    BETTER_AUTH_URL: 'https://app.example.test',
    WEB_ORIGIN: 'https://app.example.test',
    BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters',
    PLANORA_TRUSTED_PROXY_IP: '127.0.0.1',
    DATABASE_URL: 'postgresql://planora_runtime:runtime-only@127.0.0.1:5432/planora_test',
    IDENTITY_DATABASE_URL: 'postgresql://planora_identity:identity-only@127.0.0.1:5432/planora_test',
    PLATFORM_CONTROL_DATABASE_URL: 'postgresql://planora_control:runtime-only@127.0.0.1:5432/planora_test',
  };
  for (const unsafePassword of ['runtime-only', 'identity-only', 'runtim%65-only', 'identit%79-only']) {
    env.PLATFORM_CONTROL_DATABASE_URL = `postgresql://planora_control:${unsafePassword}@127.0.0.1:5432/planora_test`;
    const result = spawnSync(process.execPath, ['dist/main.js'], { env, encoding: 'utf8', timeout: 8000 });
    assert.equal(result.status, 1, 'a API não pode iniciar com credenciais compartilhadas');
    assert.match(result.stderr, /PLATFORM_CONTROL_DATABASE_URL/);
    assert.doesNotMatch(result.stderr, /runtime-only|identity-only|test-only-secret/);
  }
});
