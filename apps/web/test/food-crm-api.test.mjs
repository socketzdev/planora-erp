import test from 'node:test';
import assert from 'node:assert/strict';
import { createFoodCustomer, getFoodCustomers, updateFoodCustomer, validateCustomerInput } from '../src/food-customers-api.mjs';
import { adjustFoodStock, createFoodStockItem, getFoodStock, parseStockQuantity, validateStockInput } from '../src/food-stock-api.mjs';

const company = { tenantId: 'tenant-a', id: 'company-a' };
const branch = 'branch-a';
const customer = { id: 'customer-1', name: 'Maria Souza', phone: '11988887777', notes: '' };

test('clientes validam nome e telefone e enviam idempotência no cadastro', async () => {
  assert.deepEqual(validateCustomerInput({ name: ' Maria ', phone: '(11) 98888-7777', notes: ' sem cebola ' }), { name: 'Maria', phone: '11988887777', notes: 'sem cebola' });
  assert.equal(validateCustomerInput({ name: '', phone: '', notes: '' }), null);
  assert.equal(validateCustomerInput({ name: 'Maria', phone: '123', notes: '' }), null);
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ customer, replayed: false }) }; };
  assert.deepEqual(await createFoodCustomer(fetcher, company, branch, { name: customer.name, phone: customer.phone, notes: '' }, 'key-1'), { customer, replayed: false });
  assert.equal(request.url, '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/customers');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['idempotency-key'], 'key-1');
});

test('clientes recusam resposta divergente e limite de lista', async () => {
  await assert.rejects(getFoodCustomers(async () => ({ ok: true, json: async () => ({ customers: [{ ...customer, phone: '123' }], canManage: true, nextCursor: null }) }), company, branch), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(getFoodCustomers(async () => ({ ok: true, json: async () => ({ customers: Array.from({ length: 101 }, () => customer), canManage: true, nextCursor: null }) }), company, branch), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(updateFoodCustomer(async () => ({ ok: false, status: 409, json: async () => ({ code: 'IDEMPOTENCY_CONFLICT' }) }), company, branch, 'customer-1', customer), error => error.status === 409 && error.code === 'IDEMPOTENCY_CONFLICT');
});

test('estoque interpreta quantidades com vírgula e limita a três casas', () => {
  assert.equal(parseStockQuantity('2,5'), 2.5);
  assert.equal(parseStockQuantity('10'), 10);
  assert.equal(parseStockQuantity('1.234'), 1.234);
  assert.equal(parseStockQuantity('1.2345'), null);
  assert.equal(parseStockQuantity('-1'), null);
  assert.deepEqual(validateStockInput({ name: 'Muçarela', unit: 'kg', quantity: '2,5', minQuantity: '0,5' }), { name: 'Muçarela', unit: 'kg', quantity: 2.5, minQuantity: 0.5 });
  assert.equal(validateStockInput({ name: 'Muçarela', unit: 'caixa', quantity: '1', minQuantity: '0' }), null);
});

test('estoque lê itens e envia ajuste assinado', async () => {
  const item = { id: 'item-1', name: 'Muçarela', unit: 'kg', quantity: 2.5, minQuantity: 0.5 };
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ item }) }; };
  const creator = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ item, replayed: false }) }; };
  assert.equal((await createFoodStockItem(creator, company, branch, { name: 'Muçarela', unit: 'kg', quantity: 2.5, minQuantity: 0.5 }, 'key-1')).item.quantity, 2.5);
  assert.equal(request.options.method, 'POST');
  const adjusted = await adjustFoodStock(fetcher, company, branch, 'item-1', -1.5, 'consumo', 'pedido 12', 'key-2');
  assert.equal(adjusted.id, 'item-1');
  assert.equal(request.url, '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/stock/item-1/adjust');
  assert.equal(request.options.headers['idempotency-key'], 'key-2');
  assert.deepEqual(JSON.parse(request.options.body), { delta: -1.5, reason: 'consumo', note: 'pedido 12' });
  await assert.rejects(adjustFoodStock(fetcher, company, branch, 'item-1', 0, 'compra'), error => error.code === 'INVALID_ADJUSTMENT');
  await assert.rejects(getFoodStock(async () => ({ ok: true, json: async () => ({ items: [{ ...item, quantity: '2,5' }], canManage: true, nextCursor: null }) }), company, branch), error => error.code === 'INVALID_RESPONSE');
});


test('clientes e estoque carregam páginas adicionais, sem duplicar registros', async () => {
  const customer2 = { ...customer, id: 'customer-2', name: 'Ana Silva' };
  const item1 = { id: 'item-1', name: 'Muçarela', unit: 'kg', quantity: 2.5, minQuantity: 0.5 };
  const item2 = { ...item1, id: 'item-2', name: 'Batatas' };
  const customerUrls = [], stockUrls = [];
  const customers = await getFoodCustomers(async url => {
    customerUrls.push(url);
    return { ok: true, json: async () => customerUrls.length === 1
      ? { customers: [customer], canManage: true, nextCursor: customer.id }
      : { customers: [customer2], canManage: true, nextCursor: null } };
  }, company, branch);
  assert.deepEqual(customers.customers.map(value => value.name), ['Ana Silva', 'Maria Souza']);
  assert.equal(customerUrls[1], '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/customers?cursor=customer-1');
  const stock = await getFoodStock(async url => {
    stockUrls.push(url);
    return { ok: true, json: async () => stockUrls.length === 1
      ? { items: [item1], canManage: true, nextCursor: item1.id }
      : { items: [item2], canManage: true, nextCursor: null } };
  }, company, branch);
  assert.deepEqual(stock.items.map(value => value.name), ['Batatas', 'Muçarela']);
  assert.equal(stockUrls[1], '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/stock?cursor=item-1');
  await assert.rejects(getFoodCustomers(async () => ({
    ok: true, json: async () => ({ customers: [customer], canManage: true, nextCursor: customer.id }),
  }), company, branch), error => error.code === 'INVALID_RESPONSE');
  await assert.rejects(getFoodStock(async () => ({
    ok: true, json: async () => ({ items: [item1], canManage: true, nextCursor: item1.id }),
  }), company, branch), error => error.code === 'INVALID_RESPONSE');
});
