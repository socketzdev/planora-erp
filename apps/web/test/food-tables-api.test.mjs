import test from 'node:test';
import assert from 'node:assert/strict';
import { createFoodTable, getFoodBranches, getFoodTables } from '../src/food-tables-api.mjs';

const company = { tenantId: 'tenant-a', id: 'company-a' };
const branch = 'branch-a';
const first = { id: 'table-1', name: 'Mesa 01', area: 'Salão', capacity: 4, status: 'free', session: null };
const second = { id: 'table-2', name: 'Mesa 02', area: 'Varanda', capacity: null, status: 'occupied', session: { id: 'session-1', state: 'open', openedAt: '2026-11-05T18:00:00.000Z', partySize: 2, items: 3, totalCents: 11180 } };

test('consulta todas as unidades autorizadas da empresa', async () => {
  const fetcher = async url => ({ ok: true, json: async () => url.endsWith('cursor=next') ? { branches: [{ id: 'branch-b', name: 'Unidade B' }], nextCursor: null } : { branches: [{ id: 'branch-a', name: 'Unidade A' }], nextCursor: 'next' } });
  assert.deepEqual((await getFoodBranches(fetcher, company, new AbortController().signal)).map(item => item.id), ['branch-a', 'branch-b']);
});

test('consulta todas as páginas da unidade e mantém a permissão consistente', async () => {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push([url, options.credentials]);
    return { ok: true, json: async () => url.endsWith('cursor=table-1') ? { tables: [second], canManage: true,canServe:true, nextCursor: null } : { tables: [first], canManage: true,canServe:true, nextCursor: 'table-1' } };
  };
  const result = await getFoodTables(fetcher, company, branch, new AbortController().signal);
  assert.deepEqual(result, { tables: [first, second], canManage: true,canServe:true });
  assert.deepEqual(requests, [['/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/tables', 'include'], ['/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/tables?cursor=table-1', 'include']]);
});

test('rejeita paginação inconsistente, cíclica ou com mesas repetidas', async () => {
  let count = 0;
  const fetcher = async () => ({ ok: true, json: async () => ({ tables: [first], canManage: ++count === 1,canServe:true, nextCursor: 'table-1' }) });
  await assert.rejects(getFoodTables(fetcher, company, branch, new AbortController().signal));
});

test('envia os dados e a chave de repetição no cadastro real', async () => {
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ table: first, replayed: false }) }; };
  const result = await createFoodTable(fetcher, company, branch, { name: 'Mesa 01', area: 'Salão', capacity: 4 }, 'request-key');
  assert.equal(result.table.id, first.id);
  assert.equal(request.options.headers['idempotency-key'], 'request-key');
  assert.equal(request.options.credentials, 'include');
  assert.deepEqual(JSON.parse(request.options.body), { name: 'Mesa 01', area: 'Salão', capacity: 4 });
});

test('falhas de autorização e conflito não são apresentadas como cadastro concluído', async () => {
  const fetcher = async () => ({ ok: false, status: 409, json: async () => ({ code: 'TABLE_CONFLICT' }) });
  await assert.rejects(createFoodTable(fetcher, company, branch, first, 'request-key'), error => error.status === 409 && error.code === 'TABLE_CONFLICT');
});

test('garçom tem serviço sem permissão de cadastro e mudança de papel invalida paginação',async()=>{
  const waiter=async()=>({ok:true,json:async()=>({tables:[first],canManage:false,canServe:true,nextCursor:null})});
  const info=await getFoodTables(waiter,company,branch,new AbortController().signal);
  assert.equal(info.canManage,false);assert.equal(info.canServe,true);
  let page=0;
  const inconsistent=async()=>({ok:true,json:async()=>++page===1
    ? {tables:[first],canManage:false,canServe:true,nextCursor:'table-1'}
    : {tables:[second],canManage:false,canServe:false,nextCursor:null}});
  await assert.rejects(getFoodTables(inconsistent,company,branch,new AbortController().signal),
    error=>error.code==='INVALID_RESPONSE');
});
