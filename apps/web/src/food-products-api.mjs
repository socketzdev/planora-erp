export class FoodProductsError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar o cardápio.'); this.status = status; this.code = code; }
}

const endpoint = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/products`;
const categories = new Set(['Pizzas', 'Lanches', 'Porções', 'Bebidas', 'Sobremesas', 'Outros']);
const validProduct = product => product && typeof product.id === 'string' && product.id.length > 0 && typeof product.name === 'string' && product.name.length > 0 && typeof product.description === 'string' && categories.has(product.category) && Number.isSafeInteger(product.priceCents) && product.priceCents >= 1 && product.priceCents <= 10000000;

export function parseFoodPrice(value) {
  const input = typeof value === 'string' ? value.trim() : '';
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d{1,6})(?:,\d{1,2})?$/.test(input)) return null;
  const [whole, decimal = ''] = input.replaceAll('.', '').split(',');
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents >= 1 && cents <= 10000000 ? cents : null;
}

async function responseJson(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodProductsError(response.status); }
  if (!response.ok) throw new FoodProductsError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export async function getFoodProducts(fetcher, company, branchId, signal) {
  const products = [], seenIds = new Set(), seenCursors = new Set(); let cursor = null, canManage;
  do {
    if (seenCursors.size >= 100 || seenCursors.has(cursor)) throw new FoodProductsError(503, 'INVALID_RESPONSE');
    seenCursors.add(cursor);
    const response = await fetcher(`${endpoint(company, branchId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { credentials: 'include', cache: 'no-store', signal });
    const data = await responseJson(response);
    if (!data || !Array.isArray(data.products) || !data.products.every(validProduct) || typeof data.canManage !== 'boolean' || !(data.nextCursor === null || (typeof data.nextCursor === 'string' && data.nextCursor.length > 0)) || (canManage !== undefined && canManage !== data.canManage)) throw new FoodProductsError(503, 'INVALID_RESPONSE');
    for (const product of data.products) {
      if (seenIds.has(product.id)) throw new FoodProductsError(503, 'INVALID_RESPONSE');
      seenIds.add(product.id); products.push(product);
    }
    canManage = data.canManage; cursor = data.nextCursor;
  } while (cursor);
  return { products, canManage };
}

export async function createFoodProduct(fetcher, company, branchId, product, key) {
  const response = await fetcher(endpoint(company, branchId), { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(product) });
  const data = await responseJson(response);
  if (!data || !validProduct(data.product) || typeof data.replayed !== 'boolean') throw new FoodProductsError(503, 'INVALID_RESPONSE');
  return data;
}

export async function updateFoodProduct(fetcher, company, branchId, id, product) {
  if (typeof id !== 'string' || !id) throw new FoodProductsError(400, 'INVALID_ID');
  const response = await fetcher(`${endpoint(company, branchId)}/${encodeURIComponent(id)}`, { method: 'PATCH', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(product) });
  const data = await responseJson(response);
  if (!data || !validProduct(data.product) || data.product.id !== id) throw new FoodProductsError(503, 'INVALID_RESPONSE');
  return data.product;
}
