import test from 'node:test';
import assert from 'node:assert/strict';
import { getFoodCompanies } from '../src/food-company-access.mjs';

test('consulta somente contextos autorizados e acompanha as páginas da empresa', async () => {
  const requests = [];
  const replies = new Map([
    ['/api/tenant-contexts', { tenants: [{ id: 'tenant-a', name: 'Espaço A' }], nextCursor: null }],
    ['/api/tenant-contexts/tenant-a', { companies: [{ id: 'company-a', name: 'Cantina A', isFood: true }, { id: 'beauty', name: 'Salão', isFood: false }], nextCompanyCursor: 'next' }],
    ['/api/tenant-contexts/tenant-a?companyCursor=next', { companies: [{ id: 'company-b', name: 'Cantina B', isFood: true }], nextCompanyCursor: null }],
  ]);
  const fetcher = async url => { requests.push(url); return { ok: true, json: async () => replies.get(url) }; };
  const result = await getFoodCompanies(fetcher, new AbortController().signal);
  assert.deepEqual(result.map(item => [item.id, item.tenantId]), [['company-a', 'tenant-a'], ['company-b', 'tenant-a']]);
  assert.deepEqual(requests, [...replies.keys()]);
});

test('falha fechada sem buscar empresas se a sessão não estiver autorizada', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return { ok: false, status: 401 }; };
  await assert.rejects(getFoodCompanies(fetcher, new AbortController().signal), error => error.status === 401);
  assert.equal(calls, 1);
});

test('rejeita respostas malformadas em vez de exibir uma empresa incerta', async () => {
  const fetcher = async () => ({ ok: true, json: async () => ({ tenants: [{ id: 12, name: 'Inválido' }], nextCursor: null }) });
  await assert.rejects(getFoodCompanies(fetcher, new AbortController().signal));
});

test('interrompe paginação cíclica em vez de manter dados incompletos', async () => {
  const fetcher = async () => ({ ok: true, json: async () => ({ tenants: [], nextCursor: 'repetido' }) });
  await assert.rejects(getFoodCompanies(fetcher, new AbortController().signal), /Paginação inválida/);
});
