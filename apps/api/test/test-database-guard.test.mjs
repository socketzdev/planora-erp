import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('proteção rejeita banco remoto antes da migração de teste', () => {
  const env = { ...process.env, TEST_DATABASE_URL: 'postgresql://planora_runtime:example@127.0.0.1:5432/planora_test', TEST_MIGRATION_DATABASE_URL: 'postgresql://planora_migration:example@remote.example:5432/planora_test', TEST_PLATFORM_CONTROL_DATABASE_URL: 'postgresql://planora_control:example@127.0.0.1:5432/planora_test', TEST_PROVISION_DATABASE_URL: 'postgresql://planora_worker:example@127.0.0.1:5432/planora_test' };
  const result = spawnSync(process.execPath, ['test/check-test-database.mjs'], { env, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /banco de teste local/i);
});

test('proteção aceita apenas os papéis do mesmo banco local de testes', () => {
  const env = { ...process.env, TEST_DATABASE_URL: 'postgresql://planora_runtime:example@127.0.0.1:5432/planora_test', TEST_MIGRATION_DATABASE_URL: 'postgresql://planora_migration:example@127.0.0.1:5432/planora_test', TEST_PLATFORM_CONTROL_DATABASE_URL: 'postgresql://planora_control:example@127.0.0.1:5432/planora_test', TEST_PROVISION_DATABASE_URL: 'postgresql://planora_worker:example@127.0.0.1:5432/planora_test' };
  const result = spawnSync(process.execPath, ['test/check-test-database.mjs'], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('proteção rejeita banco de controle remoto ou com papel incorreto', () => {
  for (const url of ['postgresql://planora_control:example@remote.example:5432/planora_test', 'postgresql://planora_runtime:example@127.0.0.1:5432/planora_test']) {
    const env = { ...process.env, TEST_DATABASE_URL: 'postgresql://planora_runtime:example@127.0.0.1:5432/planora_test', TEST_MIGRATION_DATABASE_URL: 'postgresql://planora_migration:example@127.0.0.1:5432/planora_test', TEST_PLATFORM_CONTROL_DATABASE_URL: url, TEST_PROVISION_DATABASE_URL: 'postgresql://planora_worker:example@127.0.0.1:5432/planora_test' };
    assert.notEqual(spawnSync(process.execPath, ['test/check-test-database.mjs'], { env, encoding: 'utf8' }).status, 0);
  }
});

test('proteção rejeita trabalhador remoto, ausente ou com papel incorreto', () => {
  const base={...process.env,TEST_DATABASE_URL:'postgresql://planora_runtime:x@127.0.0.1:5432/planora_test',TEST_MIGRATION_DATABASE_URL:'postgresql://planora_migration:x@127.0.0.1:5432/planora_test',TEST_PLATFORM_CONTROL_DATABASE_URL:'postgresql://planora_control:x@127.0.0.1:5432/planora_test'};
  for (const url of ['', 'postgresql://planora_worker:x@remote.example:5432/planora_test', 'postgresql://planora_runtime:x@127.0.0.1:5432/planora_test']) {
    const result=spawnSync(process.execPath,['test/check-test-database.mjs'],{env:{...base,TEST_PROVISION_DATABASE_URL:url},encoding:'utf8'});
    assert.notEqual(result.status,0);
  }
});
