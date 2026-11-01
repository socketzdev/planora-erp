import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

test('inicialização sem PORT informa o problema e termina', async () => {
  const child = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '' } });
  let output = '';
  child.stderr.on('data', data => output += data);
  const [code] = await new Promise(resolve => child.on('close', (...args) => resolve(args)));
  assert.notEqual(code, 0);
  assert.match(output, /PORT/);
});

test('health responde sem expor variáveis de ambiente', async () => {
  const secret = 'segredo-de-teste';
  const child = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '19876', DATABASE_URL: 'postgresql://example:example@127.0.0.1:1/example', PLANORA_TEST_SECRET: secret }, stdio: 'ignore' });
  try {
    let response;
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw new Error('API encerrou antes de iniciar');
      try { response = await fetch('http://127.0.0.1:19876/health'); break; } catch { await delay(100); }
    }
    assert.ok(response, 'API não iniciou a tempo');
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), { status: 'ok' });
    assert.ok(!body.includes(secret));
    const ready = await fetch('http://127.0.0.1:19876/ready');
    assert.equal(ready.status, 503);
    assert.ok(!(await ready.text()).includes(secret));
  } finally { child.kill(); }
});

 test('inicialização sem DATABASE_URL informa o problema e termina', async () => {
  const child = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, PORT: '19877', DATABASE_URL: '' } });
  let output = '';
  child.stderr.on('data', data => output += data);
  const [code] = await new Promise(resolve => child.on('close', (...args) => resolve(args)));
  assert.notEqual(code, 0);
  assert.match(output, /DATABASE_URL/);
});

test('rotas de autenticação recusam uso sem configuração de identidade', async () => {
  const env = { ...process.env, PORT: '19879', DATABASE_URL: 'postgresql://example:example@127.0.0.1:1/example' };
  delete env.BETTER_AUTH_SECRET;
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  try {
    let response;
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw new Error('API encerrou antes de iniciar');
      try { response = await fetch('http://127.0.0.1:19879/api/auth/get-session'); break; } catch { await delay(100); }
    }
    assert.ok(response);
    assert.equal(response.status, 503);
  } finally { child.kill(); }
});

test('o painel da plataforma rejeita requisição sem sessão', async () => {
  const env = { ...process.env, PORT: '19883', DATABASE_URL: 'postgresql://example:example@127.0.0.1:1/example', BETTER_AUTH_URL: 'http://127.0.0.1:19883', WEB_ORIGIN: 'http://127.0.0.1:5173', BETTER_AUTH_SECRET: 'test-only-secret-at-least-thirty-two-characters' };
  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: 'ignore' });
  try {
    let response;
    for (let i=0; i<60; i++) { if (child.exitCode !== null) throw new Error('API encerrou antes de iniciar'); try { response=await fetch('http://127.0.0.1:19883/api/platform/overview'); break; } catch { await delay(100); } }
    assert.ok(response); assert.equal(response.status, 401);
  } finally { child.kill(); }
});
