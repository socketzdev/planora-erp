import {test} from 'node:test';import assert from 'node:assert/strict';
import {readScopedInsights} from '../src/food-insights-scope.mjs';
test('dados de pedidos e financeiro nunca transitam entre empresas ou períodos',()=>{
  const record={scope:'tenant-a:company-a:orders',data:[{id:'order-1',secret:'tenant-A'}]};
  assert.deepEqual(readScopedInsights(record,'tenant-a:company-a:orders'),record.data);
  assert.equal(readScopedInsights(record,'tenant-b:company-a:orders'),null);
  assert.equal(readScopedInsights(record,'tenant-a:company-b:orders'),null);
  assert.equal(readScopedInsights(record,'tenant-a:company-a:finance:30'),null);
  assert.equal(readScopedInsights(null,record.scope),null);
  assert.equal(readScopedInsights(record,''),null);
});
