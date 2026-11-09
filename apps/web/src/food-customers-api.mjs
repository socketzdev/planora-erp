export class FoodCustomersError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar os clientes.'); this.status = status; this.code = code; }
}

const endpoint = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/customers`;
const validPhone = phone => typeof phone === 'string' && (phone === '' || /^\d{8,13}$/.test(phone));
const valid = customer => customer && typeof customer.id === 'string' && typeof customer.name === 'string'
  && customer.name.length >= 1 && customer.name.length <= 100 && validPhone(customer.phone)
  && typeof customer.notes === 'string' && customer.notes.length <= 200;

async function json(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodCustomersError(response.status); }
  if (!response.ok) throw new FoodCustomersError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export function validateCustomerInput(input) {
  if (!input || typeof input.name !== 'string') return null;
  const name = input.name.trim(), notes = String(input.notes ?? '').trim(), phone = String(input.phone ?? '').replace(/\D/g, '');
  if (!name || name.length > 100 || notes.length > 200 || !validPhone(phone)) return null;
  return { name, phone, notes };
}

export async function getFoodCustomers(fetcher, company, branchId, signal) {
  const data = await json(await fetcher(endpoint(company, branchId), { credentials: 'include', cache: 'no-store', signal }));
  if (!data || !Array.isArray(data.customers) || !data.customers.every(valid) || typeof data.canManage !== 'boolean' || data.customers.length > 100) throw new FoodCustomersError(503, 'INVALID_RESPONSE');
  return data;
}

export async function createFoodCustomer(fetcher, company, branchId, input, key) {
  const response = await fetcher(endpoint(company, branchId), { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(input) });
  const data = await json(response);
  if (!data || !valid(data.customer) || typeof data.replayed !== 'boolean') throw new FoodCustomersError(503, 'INVALID_RESPONSE');
  return data;
}

export async function updateFoodCustomer(fetcher, company, branchId, id, input) {
  if (typeof id !== 'string' || !id) throw new FoodCustomersError(400, 'INVALID_ID');
  const response = await fetcher(`${endpoint(company, branchId)}/${encodeURIComponent(id)}`, { method: 'PATCH', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
  const data = await json(response);
  if (!data || !valid(data.customer) || data.customer.id !== id) throw new FoodCustomersError(503, 'INVALID_RESPONSE');
  return data.customer;
}
