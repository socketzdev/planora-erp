import test from 'node:test';
import assert from 'node:assert/strict';
import { getFoodFinance, getFoodOrders, getFoodReports } from '../src/food-insights-api.mjs';

const company = { tenantId: 'tenant-a', id: 'company-a' };
const order = { id: 'order-1', state: 'closed', openedAt: '2026-11-08T18:00:00.000Z', closedAt: '2026-11-08T19:00:00.000Z', partySize: 2, tableName: 'Mesa 01', area: 'Salão', branchName: 'Unidade', itemCents: 9390, serviceFeePercent: null, feeWaived: false, feeCents: 939, totalCents: 10329, method: 'cash' };

test('pedidos usam o limite explícito e recusam estado desconhecido', async () => {
  let url;
  const fetcher = async (target, options) => { url = target; assert.equal(options.credentials, 'include'); return { ok: true, json: async () => ({ orders: [order] }) }; };
  assert.deepEqual(await getFoodOrders(fetcher, company, 25), [order]);
  assert.equal(url, '/api/tenant-contexts/tenant-a/companies/company-a/food/orders?limit=25');
  await assert.rejects(getFoodOrders(async () => ({ ok: true, json: async () => ({ orders: [{ ...order, state: 'paid' }] }) }), company), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(getFoodOrders(fetcher, company, 0), error => error.code === 'INVALID_QUERY');
});

test('financeiro traz totais e recusa período fora do intervalo', async () => {
  const body = { days: 7, payments: [{ id: 'pay-1', createdAt: '2026-11-08T19:00:00.000Z', method: 'pix', amountCents: 10329, feeCents: 939, tableName: 'Mesa 01', branchName: 'Unidade', receivedBy: 'Ana' }], totals: { revenueCents: 10329, feeCents: 939, orders: 1, ticketCents: 10329 }, methods: [{ method: 'pix', amountCents: 10329, orders: 1 }] };
  let url;
  const data = await getFoodFinance(async target => { url = target; return { ok: true, json: async () => body }; }, company, 7);
  assert.equal(url, '/api/tenant-contexts/tenant-a/companies/company-a/food/finance?days=7');
  assert.deepEqual(data.totals, body.totals);
  await assert.rejects(getFoodFinance(async () => ({ ok: true, json: async () => ({ ...body, totals: { ...body.totals, revenueCents: -1 } }) }), company), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(getFoodFinance(async () => ({ ok: true, json: async () => body }), company, 366), error => error.code === 'INVALID_QUERY');
});

test('relatórios validam série diária, formas e produtos', async () => {
  const body = { days: 7, series: [{ date: '2026-11-08', revenueCents: 10329, orders: 1 }], methods: [{ method: 'cash', amountCents: 10329, orders: 1 }], topProducts: [{ name: 'Pizza', quantity: 2, revenueCents: 13980 }], totals: { revenueCents: 10329, orders: 1, ticketCents: 10329 } };
  let url;
  assert.deepEqual(await getFoodReports(async target => { url = target; return { ok: true, json: async () => body }; }, company, 7), body);
  assert.equal(url, '/api/tenant-contexts/tenant-a/companies/company-a/food/reports?days=7');
  await assert.rejects(getFoodReports(async () => ({ ok: true, json: async () => ({ ...body, series: [{ date: '08/11', revenueCents: 1, orders: 1 }] }) }), company), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(getFoodReports(async () => ({ ok: false, status: 403, json: async () => ({ code: 'FORBIDDEN' }) }), company), error => error.status === 403 && error.code === 'FORBIDDEN');
});

test('financeiro recebe composição de valores divididos, mas rejeita divergência',async()=>{
  const base={id:'split-1',createdAt:'2026-11-13T12:00:00.000Z',method:'mixed',
    amountCents:999,feeCents:90,tableName:'Mesa 07',branchName:'Centro',receivedBy:'Caixa',
    parts:[{method:'cash',amountCents:500},{method:'pix',amountCents:499}]};
  const body={days:7,payments:[base],totals:{revenueCents:999,feeCents:90,orders:1,ticketCents:999},
    methods:[{method:'cash',amountCents:500,orders:1},{method:'pix',amountCents:499,orders:1}]};
  const fetcher=async()=>({ok:true,json:async()=>body});
  assert.deepEqual((await getFoodFinance(fetcher,company,7)).payments[0].parts,base.parts);
  for(const parts of [[],[{method:'cash',amountCents:999}],[
    {method:'cash',amountCents:500},{method:'pix',amountCents:500}
  ],[{method:'mixed',amountCents:500},{method:'pix',amountCents:499}]]) {
    await assert.rejects(getFoodFinance(async()=>({ok:true,json:async()=>({
      ...body,payments:[{...base,parts}]} )}),company,7),e=>e.code==='INVALID_RESPONSE');
  }
});
