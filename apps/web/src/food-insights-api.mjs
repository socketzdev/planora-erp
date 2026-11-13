export class FoodInsightsError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar os dados.'); this.status = status; this.code = code; }
}

const base = company => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/food`;
const methods = new Set(['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher', 'mixed']);
const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 10_000_000_000;
const period = days => Number.isInteger(days) && days >= 1 && days <= 365;

async function parse(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodInsightsError(response.status); }
  if (!response.ok) throw new FoodInsightsError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

const validOrder = order => order && typeof order.id === 'string' && ['open', 'awaiting_bill', 'closed'].includes(order.state)
  && typeof order.openedAt === 'string' && (order.closedAt === null || typeof order.closedAt === 'string')
  && typeof order.tableName === 'string' && typeof order.branchName === 'string'
  && money(order.itemCents) && money(order.feeCents) && money(order.totalCents)
  && (order.state === 'closed' ? order.serviceFeePercent === null : Number.isInteger(order.serviceFeePercent)) && typeof order.feeWaived === 'boolean'
  && (order.method === null || methods.has(order.method));

export async function getFoodOrders(fetcher, company, limit = 50, signal) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new FoodInsightsError(400, 'INVALID_QUERY');
  const data = await parse(await fetcher(`${base(company)}/orders?limit=${limit}`, { credentials: 'include', cache: 'no-store', signal }));
  if (!data || !Array.isArray(data.orders) || data.orders.length > limit || !data.orders.every(validOrder)) throw new FoodInsightsError(503, 'INVALID_RESPONSE');
  return data.orders;
}

export async function getFoodFinance(fetcher, company, days = 30, signal) {
  if (!period(days)) throw new FoodInsightsError(400, 'INVALID_QUERY');
  const data = await parse(await fetcher(`${base(company)}/finance?days=${days}`, { credentials: 'include', cache: 'no-store', signal }));
  const valid = payment => payment && typeof payment.id === 'string' && typeof payment.createdAt === 'string' && methods.has(payment.method)
    && money(payment.amountCents) && money(payment.feeCents) && typeof payment.tableName === 'string' && typeof payment.receivedBy === 'string'
    && (payment.parts == null
      ? payment.method !== 'mixed'
      : payment.method === 'mixed' && Array.isArray(payment.parts)
        && payment.parts.length >= 2 && payment.parts.length <= 30
        && payment.parts.every(part => part && typeof part === 'object'
          && methods.has(part.method) && part.method !== 'mixed'
          && money(part.amountCents) && part.amountCents >= 1)
        && payment.parts.reduce((sum,part) => sum + part.amountCents,0) === payment.amountCents);
  if (!data || !Array.isArray(data.payments) || !data.payments.every(valid) || !data.totals || !money(data.totals.revenueCents) || !money(data.totals.feeCents)
    || !Number.isInteger(data.totals.orders) || !money(data.totals.ticketCents) || !Array.isArray(data.methods)) throw new FoodInsightsError(503, 'INVALID_RESPONSE');
  return data;
}

export async function getFoodReports(fetcher, company, days = 7, signal) {
  if (!period(days)) throw new FoodInsightsError(400, 'INVALID_QUERY');
  const data = await parse(await fetcher(`${base(company)}/reports?days=${days}`, { credentials: 'include', cache: 'no-store', signal }));
  const validDay = day => day && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && money(day.revenueCents) && Number.isInteger(day.orders);
  const validMethod = method => method && methods.has(method.method) && money(method.amountCents) && Number.isInteger(method.orders);
  const validProduct = product => product && typeof product.name === 'string' && Number.isInteger(product.quantity) && money(product.revenueCents);
  if (!data || !Array.isArray(data.series) || !data.series.every(validDay) || !Array.isArray(data.methods) || !data.methods.every(validMethod)
    || !Array.isArray(data.topProducts) || !data.topProducts.every(validProduct) || !data.totals || !money(data.totals.revenueCents)
    || !Number.isInteger(data.totals.orders) || !money(data.totals.ticketCents)) throw new FoodInsightsError(503, 'INVALID_RESPONSE');
  return data;
}
