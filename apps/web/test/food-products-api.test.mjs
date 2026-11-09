import test from 'node:test';
import assert from 'node:assert/strict';
import { createFoodProduct, getFoodProducts, parseFoodPrice, updateFoodProduct } from '../src/food-products-api.mjs';

const company = { tenantId: 'tenant-a', id: 'company-a' }, branch = 'branch-a';
const product = { id: 'product-1', name: 'Pizza Calabresa', description: 'Grande', category: 'Pizzas', priceCents: 6990 };

test('converte valores brasileiros em centavos sem arredondamento silencioso', () => {
  assert.equal(parseFoodPrice('69,90'), 6990);
  assert.equal(parseFoodPrice('1.234,5'), 123450);
  assert.equal(parseFoodPrice('10'), 1000);
  for (const value of ['0', '-1', '1,234', '1.2', '100.000,01', 'abc']) assert.equal(parseFoodPrice(value), null);
});

test('consulta produtos e mantém a permissão consistente nas páginas da unidade', async () => {
  const requests = [];
  const fetcher = async (url, options) => { requests.push([url, options.credentials]); return { ok: true, json: async () => ({ products: [product], canManage: true, nextCursor: null }) }; };
  assert.deepEqual(await getFoodProducts(fetcher, company, branch, new AbortController().signal), { products: [product], canManage: true });
  assert.deepEqual(requests, [['/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/products', 'include']]);
});

test('rejeita produto malformado e falha de autorização', async () => {
  const malformed = async () => ({ ok: true, json: async () => ({ products: [{ ...product, priceCents: 2.5 }], canManage: true, nextCursor: null }) });
  await assert.rejects(getFoodProducts(malformed, company, branch, new AbortController().signal));
  const forbidden = async () => ({ ok: false, status: 403, json: async () => ({ code: 'FORBIDDEN' }) });
  await assert.rejects(createFoodProduct(forbidden, company, branch, product, 'key'), error => error.status === 403);
});

test('cadastro envia o preço inteiro e a chave idempotente', async () => {
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ product, replayed: false }) }; };
  const input = { name: product.name, description: product.description, category: product.category, priceCents: product.priceCents };
  assert.equal((await createFoodProduct(fetcher, company, branch, input, 'key')).product.id, product.id);
  assert.deepEqual(JSON.parse(request.options.body), input);
  assert.equal(request.options.headers['idempotency-key'], 'key');
  assert.equal(request.options.credentials, 'include');
});

test('edição envia PATCH somente ao produto indicado e recusa resposta divergente', async () => {
  const product = { id: 'product-1', name: 'Pizza', description: '', category: 'Pizzas', priceCents: 7490 };
  let request;
  const fetcher = async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ product }) }; };
  assert.deepEqual(await updateFoodProduct(fetcher, company, branch, 'product-1', { name: 'Pizza', description: '', category: 'Pizzas', priceCents: 7490 }), product);
  assert.equal(request.url, '/api/tenant-contexts/tenant-a/companies/company-a/branches/branch-a/food/products/product-1');
  assert.equal(request.options.method, 'PATCH');
  await assert.rejects(updateFoodProduct(async () => ({ ok: true, json: async () => ({ product: { ...product, id: 'other' } }) }), company, branch, 'product-1', { name: 'Pizza', description: '', category: 'Pizzas', priceCents: 7490 }), error => error.code === 'INVALID_RESPONSE');
});
