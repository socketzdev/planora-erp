export class FoodPosError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível registrar a venda de balcão.'); this.status = status; this.code = code; }
}

const endpoint = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/pos/sales`;
const methods = new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
const validItem = item => item && typeof item.productId === 'string' && item.productId.length > 0
  && typeof item.name === 'string' && item.name.length > 0 && Number.isSafeInteger(item.unitPriceCents)
  && item.unitPriceCents >= 1 && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99;
const validSale = sale => sale && typeof sale.id === 'string' && sale.id.length > 0
  && methods.has(sale.method) && Number.isSafeInteger(sale.amountCents) && sale.amountCents >= 1 && sale.amountCents <= 10000000000
  && typeof sale.createdAt === 'string' && !Number.isNaN(Date.parse(sale.createdAt))
  && Array.isArray(sale.items) && sale.items.length >= 1 && sale.items.length <= 50 && sale.items.every(validItem)
  && sale.items.reduce((sum,item) => sum + item.unitPriceCents*item.quantity,0) === sale.amountCents;

async function json(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodPosError(response.status); }
  if (!response.ok) throw new FoodPosError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export function validatePosCart(items, method) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 50 || !methods.has(method)) return null;
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (!item || typeof item.productId !== 'string' || !item.productId
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99
      || seen.has(item.productId)) return null;
    seen.add(item.productId);
    result.push({productId:item.productId,quantity:item.quantity});
  }
  return result;
}

export async function createFoodPosSale(fetcher, company, branchId, items, method, key) {
  const cart = validatePosCart(items,method);
  if (!cart) throw new FoodPosError(400,'INVALID_SALE');
  if (typeof key !== 'string' || !key) throw new FoodPosError(400,'INVALID_IDEMPOTENCY_KEY');
  const data = await json(await fetcher(endpoint(company,branchId),{
    method:'POST',credentials:'include',cache:'no-store',
    headers:{'content-type':'application/json','idempotency-key':key},
    body:JSON.stringify({items:cart,method}),
  }));
  if (!data || !validSale(data.sale) || typeof data.replayed !== 'boolean') throw new FoodPosError(503,'INVALID_RESPONSE');
  return data;
}

export async function getFoodPosSales(fetcher, company, branchId, signal, limit = 20) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new FoodPosError(400,'INVALID_QUERY');
  const data = await json(await fetcher(`${endpoint(company,branchId)}?limit=${limit}`,{credentials:'include',cache:'no-store',signal}));
  if (!data || !Array.isArray(data.sales) || data.sales.length > limit || !data.sales.every(validSale)
    || typeof data.canSell!=='boolean') throw new FoodPosError(503,'INVALID_RESPONSE');
  return { sales:data.sales, canSell:data.canSell };
}
