export class FoodStockError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar o estoque.'); this.status = status; this.code = code; }
}

const units = new Set(['un', 'kg', 'g', 'l', 'ml']);
const reasons = new Set(['compra', 'consumo', 'perda', 'ajuste']);
const endpoint = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/stock`;

const quantity = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000
  && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6;
const validItem = item => item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.length >= 1 && item.name.length <= 100
  && units.has(item.unit) && quantity(item.quantity) && quantity(item.minQuantity);

async function json(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodStockError(response.status); }
  if (!response.ok) throw new FoodStockError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export function parseStockQuantity(text) {
  const clean = String(text ?? '').trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? value : null;
}

export function validateStockInput(input) {
  if (!input || typeof input.name !== 'string') return null;
  const name = input.name.trim();
  if (!name || name.length > 100 || !units.has(input.unit)) return null;
  const initial = parseStockQuantity(input.quantity), min = parseStockQuantity(input.minQuantity);
  if (initial === null || min === null) return null;
  return { name, unit: input.unit, quantity: initial, minQuantity: min };
}

export async function getFoodStock(fetcher, company, branchId, signal) {
  const items = [], seenIds = new Set(), seenCursors = new Set(); let cursor = null, canManage;
  do {
    if (seenCursors.size >= 100 || seenCursors.has(cursor)) throw new FoodStockError(503, 'INVALID_RESPONSE');
    seenCursors.add(cursor);
    const data = await json(await fetcher(`${endpoint(company, branchId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { credentials: 'include', cache: 'no-store', signal }));
    if (!data || !Array.isArray(data.items) || data.items.length > 100 || !data.items.every(validItem)
      || typeof data.canManage !== 'boolean' || !(data.nextCursor === null || (typeof data.nextCursor === 'string' && data.nextCursor.length > 0))
      || (canManage !== undefined && canManage !== data.canManage)) throw new FoodStockError(503, 'INVALID_RESPONSE');
    for (const item of data.items) {
      if (seenIds.has(item.id)) throw new FoodStockError(503, 'INVALID_RESPONSE');
      seenIds.add(item.id); items.push(item);
    }
    canManage = data.canManage; cursor = data.nextCursor;
  } while (cursor);
  items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  return { items, canManage };
}

export async function createFoodStockItem(fetcher, company, branchId, input, key) {
  const response = await fetcher(endpoint(company, branchId), { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(input) });
  const data = await json(response);
  if (!data || !validItem(data.item) || typeof data.replayed !== 'boolean') throw new FoodStockError(503, 'INVALID_RESPONSE');
  return data;
}

export async function adjustFoodStock(fetcher, company, branchId, id, delta, reason, note = '', key) {
  if (typeof id !== 'string' || !id || typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0 || !reasons.has(reason)) throw new FoodStockError(400, 'INVALID_ADJUSTMENT');
  if (typeof key !== 'string' || !key) throw new FoodStockError(400, 'INVALID_IDEMPOTENCY_KEY');
  const response = await fetcher(`${endpoint(company, branchId)}/${encodeURIComponent(id)}/adjust`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify({ delta, reason, note }) });
  const data = await json(response);
  if (!data || !validItem(data.item) || data.item.id !== id) throw new FoodStockError(503, 'INVALID_RESPONSE');
  return data.item;
}
