export class FoodSessionError extends Error {
  constructor(status, code = 'UNAVAILABLE') { super('Não foi possível consultar o atendimento.'); this.status = status; this.code = code; }
}

const base = (company, branchId) => `/api/tenant-contexts/${encodeURIComponent(company.tenantId)}/companies/${encodeURIComponent(company.id)}/branches/${encodeURIComponent(branchId)}`;
const sessionEndpoint = (company, branchId, tableId) => `${base(company, branchId)}/food/tables/${encodeURIComponent(tableId)}/session`;
const itemEndpoint = (company, branchId, tableId, itemId) => `${sessionEndpoint(company, branchId, tableId)}/items/${encodeURIComponent(itemId)}`;
const itemStates = new Set(['draft', 'sent', 'preparing', 'ready', 'delivered', 'cancelled']);
const sessionStates = new Set(['open', 'awaiting_bill']);

const validNotes = value => typeof value === 'string' && value.length <= 300 && !/[\u0000-\u001f\u007f]/.test(value);
const validMoney = value => Number.isSafeInteger(value) && value >= 0 && value <= 10_000_000_000;

export const validItem = item => item && typeof item === 'object'
  && typeof item.id === 'string' && item.id.length > 0
  && typeof item.productId === 'string' && item.productId.length > 0
  && typeof item.name === 'string' && item.name.length > 0
  && Number.isSafeInteger(item.unitPriceCents) && item.unitPriceCents >= 1 && item.unitPriceCents <= 10_000_000
  && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99
  && validNotes(item.notes) && itemStates.has(item.state);

const validEvent = event => event && typeof event.at === 'string' && event.at.length > 0 && typeof event.actor === 'string' && event.actor.length > 0 && typeof event.event === 'string' && event.event.length > 0;

export const validSessionItem = validItem;

export const validSession = session => session && typeof session === 'object'
  && typeof session.id === 'string' && session.id.length > 0
  && sessionStates.has(session.state)
  && typeof session.openedAt === 'string' && session.openedAt.length > 0
  && (session.partySize === null || (Number.isInteger(session.partySize) && session.partySize >= 1 && session.partySize <= 30))
  && validNotes(session.notes)
  && typeof session.openedBy === 'string' && session.openedBy.length > 0
  && (session.customerId === undefined || session.customerId === null || typeof session.customerId === 'string')
  && (session.customerName === undefined || session.customerName === null || typeof session.customerName === 'string')
  && Array.isArray(session.items) && session.items.every(validItem)
  && validMoney(session.totalCents) && Number.isSafeInteger(session.itemCount) && session.itemCount >= 0 && Number.isSafeInteger(session.quantity) && session.quantity >= 0
  && Array.isArray(session.events) && session.events.length <= 200 && session.events.every(validEvent)
  && (session.eventsTruncated === undefined || typeof session.eventsTruncated === 'boolean');

async function responseJson(response) {
  let data;
  try { data = await response.json(); } catch { throw new FoodSessionError(response.status); }
  if (!response.ok) throw new FoodSessionError(response.status, typeof data?.code === 'string' ? data.code : 'UNAVAILABLE');
  return data;
}

export async function getFoodSession(fetcher, company, branchId, tableId, signal) {
  const response = await fetcher(sessionEndpoint(company, branchId, tableId), { credentials: 'include', cache: 'no-store', signal });
  const data = await responseJson(response);
  if (!data || typeof data !== 'object' || (data.session !== null && !validSession(data.session))) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return { tableId: data.tableId, session: data.session ?? null };
}

export async function openFoodSession(fetcher, company, branchId, tableId, input, key) {
  const response = await fetcher(sessionEndpoint(company, branchId, tableId), { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(input) });
  const data = await responseJson(response);
  if (!data || !data.session || !validSession({ ...data.session, items: [], totalCents: 0, itemCount: 0, quantity: 0, events: [] }) || typeof data.replayed !== 'boolean') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function addSessionItem(fetcher, company, branchId, tableId, input, key) {
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/items`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(input) });
  const data = await responseJson(response);
  if (!data || !validItem(data.item) || typeof data.replayed !== 'boolean') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function updateSessionItem(fetcher, company, branchId, tableId, itemId, patch) {
  if (!patch || typeof patch !== 'object') throw new FoodSessionError(400, 'INVALID_INPUT');
  const keys = Object.keys(patch);
  if (!keys.length || !keys.every(key => key === 'quantity' || key === 'notes')) throw new FoodSessionError(400, 'INVALID_INPUT');
  if (patch.quantity !== undefined && (!Number.isInteger(patch.quantity) || patch.quantity < 1 || patch.quantity > 99)) throw new FoodSessionError(400, 'INVALID_INPUT');
  if (patch.notes !== undefined && (typeof patch.notes !== 'string' || patch.notes.length > 200 || /[\u0000-\u001f\u007f]/.test(patch.notes))) throw new FoodSessionError(400, 'INVALID_INPUT');
  const response = await fetcher(itemEndpoint(company, branchId, tableId, itemId), { method: 'PATCH', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
  const data = await responseJson(response);
  if (!data || data.status !== 'updated') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function removeSessionItem(fetcher, company, branchId, tableId, itemId) {
  const response = await fetcher(itemEndpoint(company, branchId, tableId, itemId), { method: 'DELETE', credentials: 'include', cache: 'no-store' });
  const data = await responseJson(response);
  if (!data || data.status !== 'removed') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function sendSessionItems(fetcher, company, branchId, tableId) {
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/send`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: '{}' });
  const data = await responseJson(response);
  if (!data || !Number.isSafeInteger(data.sent) || data.sent < 0
    || !(data.printJobId === null || (typeof data.printJobId === 'string' && data.printJobId.length > 0))
    || (data.sent > 0 && data.printJobId === null)) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

const advanceActions = new Set(['preparing', 'ready', 'delivered', 'cancelled']);
export async function advanceSessionItem(fetcher, company, branchId, tableId, itemId, action) {
  if (!advanceActions.has(action)) throw new FoodSessionError(400, 'INVALID_INPUT');
  const response = await fetcher(`${itemEndpoint(company, branchId, tableId, itemId)}/advance`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
  const data = await responseJson(response);
  if (!data || data.status !== 'advanced') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function closeFoodSession(fetcher, company, branchId, tableId, sessionId, method) {
  if (typeof sessionId !== 'string' || !sessionId) throw new FoodSessionError(400, 'INVALID_SESSION_ID');
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/close`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, method }) });
  const data = await responseJson(response);
  if (!data || data.state !== 'closed' || !validMoney(data.amountCents) || !validMoney(data.feeCents)
    || data.feeCents > data.amountCents || typeof data.replayed !== 'boolean'
    || !['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher'].includes(data.method)) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

const splitPaymentMethods = new Set(['cash','pix','card_credit','card_debit','meal_voucher']);

// Um só commit atômico no banco: não registra parte da conta isoladamente.
// Depois de falha de rede, repetir exatamente a mesma lista recupera o fechamento.
export async function closeFoodSessionSplit(fetcher, company, branchId, tableId, sessionId, parts) {
  if (typeof sessionId !== 'string' || !sessionId) throw new FoodSessionError(400, 'INVALID_SESSION_ID');
  if (!Array.isArray(parts) || parts.length < 2 || parts.length > 30)
    throw new FoodSessionError(400, 'INVALID_SPLIT');
  let total = 0;
  for (const part of parts) {
    if (!part || typeof part !== 'object' || Array.isArray(part)
      || Object.keys(part).length !== 2
      || !splitPaymentMethods.has(part.method)
      || !Number.isSafeInteger(part.amountCents)
      || part.amountCents < 1 || part.amountCents > 10_000_000_000)
      throw new FoodSessionError(400, 'INVALID_SPLIT');
    total += part.amountCents;
    if (!Number.isSafeInteger(total) || total > 10_000_000_000)
      throw new FoodSessionError(400, 'INVALID_SPLIT');
  }
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/close-split`, {
    method: 'POST', credentials: 'include', cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, parts }),
  });
  const data = await responseJson(response);
  if (!data || data.state !== 'closed' || data.method !== 'mixed'
    || !validMoney(data.amountCents) || !validMoney(data.feeCents)
    || data.feeCents > data.amountCents || data.amountCents !== total
    || typeof data.replayed !== 'boolean') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function closeFoodSessionByItems(fetcher,company,branchId,tableId,sessionId,parts,allocations){
  if(typeof sessionId!=='string'||!sessionId||!Array.isArray(parts)||parts.length<2||parts.length>30
    ||!Array.isArray(allocations)||allocations.length<2||allocations.length>200)
    throw new FoodSessionError(400,'INVALID_SPLIT');
  let amount=0;
  for(const part of parts){
    if(!part||typeof part!=='object'||Object.keys(part).length!==2
      ||!splitPaymentMethods.has(part.method)||!Number.isSafeInteger(part.amountCents)
      ||part.amountCents<1||part.amountCents>10_000_000_000)
      throw new FoodSessionError(400,'INVALID_SPLIT');
    amount+=part.amountCents;
    if(!Number.isSafeInteger(amount)||amount>10_000_000_000)
      throw new FoodSessionError(400,'INVALID_SPLIT');
  }
  const seen=new Set();
  for(const part of allocations){
    if(!part||typeof part!=='object'||Object.keys(part).length!==3
      ||typeof part.itemId!=='string'
      ||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part.itemId)
      ||!Number.isInteger(part.payer)||part.payer<1||part.payer>parts.length
      ||!Number.isInteger(part.quantity)||part.quantity<1||part.quantity>99)
      throw new FoodSessionError(400,'INVALID_SPLIT');
    const pair=part.itemId.toLowerCase()+':'+part.payer;
    if(seen.has(pair))throw new FoodSessionError(400,'INVALID_SPLIT');
    seen.add(pair);
  }
  const data=await responseJson(await fetcher(sessionEndpoint(company,branchId,tableId)+'/close-items',{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({sessionId,parts,allocations})
  }));
  if(!data||data.state!=='closed'||data.method!=='mixed'||typeof data.replayed!=='boolean'
    ||!validMoney(data.amountCents)||data.amountCents!==amount||!validMoney(data.feeCents))
    throw new FoodSessionError(503,'INVALID_RESPONSE');
  return data;
}

export async function transferFoodSession(fetcher, company, branchId, tableId, targetTableId) {
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/transfer`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ targetTableId }) });
  const data = await responseJson(response);
  if (!data || data.state !== 'transferred' || data.tableId !== targetTableId) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function requestSessionBill(fetcher, company, branchId, tableId) {
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/request-bill`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: '{}' });
  const data = await responseJson(response);
  if (!data || data.state !== 'awaiting_bill' || !validMoney(data.totalCents) || !Number.isSafeInteger(data.itemCount)) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return data;
}

export async function getKitchen(fetcher, company, branchId, signal) {
  const response = await fetcher(`${base(company, branchId)}/food/kitchen`, { credentials: 'include', cache: 'no-store', signal });
  const data = await responseJson(response);
  const validKitchenItem = item => item && typeof item.id === 'string' && typeof item.name === 'string' && Number.isInteger(item.quantity) && item.quantity >= 1 && typeof item.notes === 'string' && ['sent', 'preparing', 'ready'].includes(item.state) && typeof item.tableId === 'string' && typeof item.tableName === 'string' && typeof item.tableArea === 'string' && typeof item.sessionId === 'string' && (item.sentAt === null || typeof item.sentAt === 'string');
  if (!data || !Array.isArray(data.items) || !data.items.every(validKitchenItem)) throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return { items: data.items };
}

export async function setSessionFeeWaiver(fetcher, company, branchId, tableId, waived) {
  if (typeof waived !== 'boolean') throw new FoodSessionError(400, 'INVALID_INPUT');
  const response = await fetcher(`${sessionEndpoint(company, branchId, tableId)}/service-fee`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ waived }) });
  const data = await responseJson(response);
  if (!data || typeof data.feeWaived !== 'boolean') throw new FoodSessionError(503, 'INVALID_RESPONSE');
  return { feeWaived: data.feeWaived, changed: data.changed === true };
}

export async function linkFoodSessionCustomer(fetcher,company,branchId,tableId,customerId) {
  if (!(customerId === null || (typeof customerId === 'string' && customerId.length>0)))
    throw new FoodSessionError(400,'INVALID_CUSTOMER');
  const response=await fetcher(`${sessionEndpoint(company,branchId,tableId)}/customer`,{
    method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},
    body:JSON.stringify({customerId}),
  });
  const data=await responseJson(response);
  if (!data || typeof data.changed!=='boolean'
    || !(data.customerId===null || (typeof data.customerId==='string'&&data.customerId.length>0))
    || !(data.customerName===null || typeof data.customerName==='string'))
    throw new FoodSessionError(503,'INVALID_RESPONSE');
  return { customerId:data.customerId,customerName:data.customerName,changed:data.changed };
}
