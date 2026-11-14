import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provisionWorkerConfig,foodEventMaintenanceConfig } from '../dist/provisioning/config.js';

test('trabalhador aceita somente credencial dedicada e intervalo limitado', () => {
  const valid='postgresql://planora_worker:example@127.0.0.1:55439/planora_dev';
  assert.deepEqual(provisionWorkerConfig(valid,undefined),{connectionString:valid,intervalMs:2000});
  assert.equal(provisionWorkerConfig(valid,'250').intervalMs,250);
  for (const url of [undefined,'', 'postgresql://planora_runtime:x@127.0.0.1/planora_dev', 'postgresql://planora_worker:x@127.0.0.1/planora_dev?user=planora_migration', 'https://example.test/db']) assert.equal(provisionWorkerConfig(url,undefined),null);
  for (const interval of ['0','249','60001','x','1.5']) assert.equal(provisionWorkerConfig(valid,interval),null);
});

test('outbox SSE exige retenção segura e intervalos limitados',()=>{
 assert.deepEqual(foodEventMaintenanceConfig(undefined,undefined),{retentionDays:15,intervalMs:3600000,batchSize:1000});
 assert.equal(foodEventMaintenanceConfig('90','900000').retentionDays,90);
 for(const [days,interval] of [['14',undefined],['0',undefined],['91',undefined],[undefined,'0'],[undefined,'899999'],[undefined,'86400001'],['NaN',undefined]])
  assert.equal(foodEventMaintenanceConfig(days,interval),null);
});
