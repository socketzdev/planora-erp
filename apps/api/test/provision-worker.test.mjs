import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provisionWorkerConfig } from '../dist/provisioning/config.js';

test('trabalhador aceita somente credencial dedicada e intervalo limitado', () => {
  const valid='postgresql://planora_worker:example@127.0.0.1:55439/planora_dev';
  assert.deepEqual(provisionWorkerConfig(valid,undefined),{connectionString:valid,intervalMs:2000});
  assert.equal(provisionWorkerConfig(valid,'250').intervalMs,250);
  for (const url of [undefined,'', 'postgresql://planora_runtime:x@127.0.0.1/planora_dev', 'postgresql://planora_worker:x@127.0.0.1/planora_dev?user=planora_migration', 'https://example.test/db']) assert.equal(provisionWorkerConfig(url,undefined),null);
  for (const interval of ['0','249','60001','x','1.5']) assert.equal(provisionWorkerConfig(valid,interval),null);
});
