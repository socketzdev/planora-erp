import test from 'node:test';
import assert from 'node:assert/strict';
import { getFoodConfig, setFoodServiceFee } from '../src/food-config-api.mjs';

const company = { tenantId: 'tenant-a', id: 'company-a' };

test('consulta a taxa e a permissão sem presumir gerenciamento', async () => {
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ serviceFeePercent: 10 }) }; };
  assert.deepEqual(await getFoodConfig(fetcher, company, 'branch-a'), { serviceFeePercent: 10, canManage: false });
  assert.equal(request.url, '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/config');
  assert.equal(request.options.credentials, 'include');
});

test('grava somente percentuais inteiros entre 0 e 20', async () => {
  let body;
  const fetcher = async (_url, options) => { body = JSON.parse(options.body); return { ok: true, json: async () => ({ serviceFeePercent: body.serviceFeePercent }) }; };
  assert.deepEqual(await setFoodServiceFee(fetcher, company, 'branch-a', 12), { serviceFeePercent: 12 });
  assert.deepEqual(body, { serviceFeePercent: 12 });
  for (const invalid of [-1, 21, 2.5, '10']) await assert.rejects(setFoodServiceFee(fetcher, company, 'branch-a', invalid), error => error.code === 'INVALID_CONFIG');
});

test('recusa resposta inválida e propaga a recusa do servidor', async () => {
  await assert.rejects(getFoodConfig(async () => ({ ok: true, json: async () => ({ serviceFeePercent: 50 }) }), company, 'branch-a'), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(setFoodServiceFee(async () => ({ ok: false, status: 403, json: async () => ({ code: 'FORBIDDEN' }) }), company, 'branch-a', 5), error => error.status === 403 && error.code === 'FORBIDDEN');
});
