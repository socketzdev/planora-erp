export class FoodConfigError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar as configurações.'); this.status = status; this.code = code; }
}

const endpoint = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}/food/config`;
export const validServiceFee = value => Number.isInteger(value) && value >= 0 && value <= 20;

async function parse(response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new FoodConfigError(response.status, typeof body?.code === 'string' ? body.code : undefined);
  if (!body || !validServiceFee(body.serviceFeePercent)) throw new FoodConfigError(502, 'INVALID_RESPONSE');
  return body;
}

export async function getFoodConfig(fetcher, company, branchId, signal) {
  const body = await parse(await fetcher(endpoint(company, branchId), { credentials: 'include', cache: 'no-store', signal }));
  return { serviceFeePercent: body.serviceFeePercent, canManage: body.canManage === true };
}

export async function setFoodServiceFee(fetcher, company, branchId, serviceFeePercent) {
  if (!validServiceFee(serviceFeePercent)) throw new FoodConfigError(400, 'INVALID_CONFIG');
  const body = await parse(await fetcher(endpoint(company, branchId), { method: 'PUT', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ serviceFeePercent }) }));
  return { serviceFeePercent: body.serviceFeePercent };
}
