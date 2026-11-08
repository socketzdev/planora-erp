import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type SessionRequest = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
type TableRequest = SessionRequest & { params: SessionRequest['params'] & { tableId: string } };
type ItemRequest = TableRequest & { params: TableRequest['params'] & { itemId: string } };
const notesPattern = /[\u0000-\u001f\u007f]/;

function ids(params: SessionRequest['params']) {
  const tenantId = params.tenantId.toLowerCase(), companyId = params.companyId.toLowerCase(), branchId = params.branchId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) && uuid.test(branchId) ? { tenantId, companyId, branchId } : null;
}

async function readJson(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | null> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); return null; }
  if (!await prepareAuthBody(req, res)) return null;
  try {
    const value = JSON.parse((req as IncomingMessage & { body: string }).body) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) { respond(res, 400, { code: 'INVALID_JSON' }); return null; }
    return value as Record<string, unknown>;
  } catch { respond(res, 400, { code: 'INVALID_JSON' }); return null; }
}

function onlyKeys(body: Record<string, unknown>, allowed: string[]): boolean {
  const keys = Object.keys(body);
  return keys.length <= allowed.length && keys.every(key => allowed.includes(key));
}

function mapWrite(row: Record<string, unknown> | null | undefined): { status: number; body: object } | null {
  if (!row) return null;
  if (row.error === 'forbidden') return { status: 403, body: { code: 'FORBIDDEN' } };
  if (row.error === 'not_found') return { status: 404, body: { code: 'NOT_FOUND' } };
  if (row.error === 'table_unavailable') return { status: 409, body: { code: 'TABLE_UNAVAILABLE', status: row.status } };
  if (row.error === 'session_closed') return { status: 409, body: { code: 'SESSION_CLOSED', state: row.state } };
  if (row.error === 'pending_drafts') return { status: 409, body: { code: 'BILL_PENDING_DRAFTS' } };
  if (row.error === 'idempotency_conflict') return { status: 409, body: { code: 'IDEMPOTENCY_CONFLICT' } };
  if (row.error === 'invalid') return { status: 409, body: { code: 'ITEM_STATE_CONFLICT' } };
  return null;
}

function sqlError(error: unknown): TenantAccessError | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = String(error.code);
  if (code === '22023') return new TenantAccessError(400, 'INVALID_INPUT');
  if (code === '23505') return new TenantAccessError(409, 'SESSION_CONFLICT');
  if (code === '55P03') return new TenantAccessError(503, 'UNAVAILABLE');
  return null;
}

export async function getFoodSession(req: TableRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const table = (await client.query('SELECT 1 FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND id=$4', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rowCount;
      if (!table) return null;
      const sessionResult = await client.query(`SELECT s.id, s.state, s.opened_at AS "openedAt", s.party_size AS "partySize", s.notes, s.fee_waived AS "feeWaived", u.name AS "openedBy",
          COALESCE((SELECT SUM(i.unit_price_cents * i.quantity) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "itemCents",
          COALESCE((SELECT c.service_fee_percent FROM public.food_branch_config c WHERE c.tenant_id=s.tenant_id AND c.company_id=s.company_id AND c.branch_id=s.branch_id), 0)::int AS "serviceFeePercent",
          COALESCE((SELECT COUNT(*) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "itemCount",
          COALESCE((SELECT SUM(i.quantity) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "quantity"
        FROM public.food_table_session s JOIN public."user" u ON u.id = s.opened_by
        WHERE s.tenant_id=$1 AND s.company_id=$2 AND s.branch_id=$3 AND s.table_id=$4 AND s.state <> 'closed'`, [scope.tenantId, scope.companyId, scope.branchId, tableId]);
      const session = sessionResult.rows[0] as undefined | { id: string; state: string; openedAt: Date; partySize: number | null; notes: string; feeWaived: boolean; openedBy: string; itemCents: string | number; serviceFeePercent: string | number; itemCount: string | number; quantity: string | number };
      if (!session) return { tableId, session: null };
      // Meio centavo para cima; mesma regra das migrações 0053/0054 (não alterar em só um lado).
      const itemCents = Number(session.itemCents);
      const serviceFeePercent = Number(session.serviceFeePercent);
      const feeCents = session.feeWaived ? 0 : Math.floor((itemCents * serviceFeePercent + 50) / 100);
      const items = (await client.query(`SELECT i.id, i.product_id AS "productId", i.name, i.unit_price_cents AS "unitPriceCents", i.quantity, i.notes, i.state, i.added_at AS "addedAt", p.category
        FROM public.food_session_item i JOIN public.food_product p ON p.tenant_id=i.tenant_id AND p.company_id=i.company_id AND p.branch_id=i.branch_id AND p.id=i.product_id
        WHERE i.tenant_id=$1 AND i.company_id=$2 AND i.branch_id=$3 AND i.session_id=$4
        ORDER BY i.added_at, i.id`, [scope.tenantId, scope.companyId, scope.branchId, session.id])).rows;
      const events = (await client.query(`SELECT e.at, u.name AS actor, e.event, e.details FROM public.food_session_event e JOIN public."user" u ON u.id = e.actor
        WHERE e.tenant_id=$1 AND e.company_id=$2 AND e.branch_id=$3 AND e.session_id=$4 ORDER BY e.at, e.id`, [scope.tenantId, scope.companyId, scope.branchId, session.id])).rows;
      return { tableId, session: { ...session,
        itemCents, serviceFeePercent, feeCents, totalCents: itemCents + feeCents, itemCount: Number(session.itemCount), quantity: Number(session.quantity), items, events } };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function openFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['partySize', 'notes'])) return respond(res, 400, { code: 'INVALID_SESSION' });
    const partySize = body.partySize ?? null;
    if (partySize !== null && (typeof partySize !== 'number' || !Number.isInteger(partySize) || partySize < 1 || partySize > 30)) return respond(res, 400, { code: 'INVALID_SESSION' });
    const notes = typeof body.notes === 'string' ? body.notes.trim() : body.notes === undefined ? '' : null;
    if (notes === null || notes.length > 300 || notesPattern.test(notes)) return respond(res, 400, { code: 'INVALID_SESSION' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const written = await client.query('SELECT public.food_open_table_session($1,$2,$3,$4,$5,$6,$7) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, partySize, notes, key.toLowerCase()]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, result.replayed === true ? 200 : 201, result.session ? { session: result.session, replayed: result.replayed === true } : result);
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function addSessionItem(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['productId', 'quantity', 'notes'])) return respond(res, 400, { code: 'INVALID_ITEM' });
    const productId = typeof body.productId === 'string' ? body.productId.toLowerCase() : '';
    const quantity = body.quantity;
    if (!uuid.test(productId) || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return respond(res, 400, { code: 'INVALID_ITEM' });
    const notes = typeof body.notes === 'string' ? body.notes.trim() : body.notes === undefined ? '' : null;
    if (notes === null || notes.length > 200 || notesPattern.test(notes)) return respond(res, 400, { code: 'INVALID_ITEM' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const session = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!session) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_add_session_item($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, session.id, productId, quantity, notes, key.toLowerCase()]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, result.replayed === true ? 200 : 201, result.item ? { item: result.item, replayed: result.replayed === true } : result);
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

async function itemMutation(req: ItemRequest, res: ServerResponse, service: Service, trustedOrigin: string, action: 'update' | 'remove' | 'advance' | 'send'): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    const itemId = 'itemId' in req.params ? String(req.params.itemId).toLowerCase() : null;
    const session = { id: undefined as string | undefined };
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const sessionRow = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!sessionRow) return { error: 'not_found' };
      session.id = sessionRow.id;
      if (action === 'send') {
        const written = await client.query('SELECT public.food_send_session_items($1,$2,$3,$4,$5) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id]);
        return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
      }
      if (itemId === null || !uuid.test(itemId)) return { error: 'invalid' };
      if (action === 'update') {
        if (!onlyKeys(body, ['quantity', 'notes']) || (body.quantity === undefined && body.notes === undefined)) return { error: 'invalid' };
        const quantity = body.quantity === undefined ? null : body.quantity;
        const notes = body.notes === undefined ? null : body.notes;
        if (quantity !== null && (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99)) return { error: 'invalid' };
        if (notes !== null && (typeof notes !== 'string' || notes.length > 200 || notesPattern.test(notes))) return { error: 'invalid' };
        const written = await client.query('SELECT public.food_update_session_item($1,$2,$3,$4,$5,$6,$7,$8) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, itemId, quantity, notes === null ? null : notes.trim()]);
        return { status: String(written.rows[0]?.result ?? 'invalid') };
      }
      if (action === 'remove') {
        if (!onlyKeys(body, [])) return { error: 'invalid' };
        const written = await client.query('SELECT public.food_remove_session_item($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, itemId]);
        return { status: String(written.rows[0]?.result ?? 'invalid') };
      }
      if (!onlyKeys(body, ['action']) || typeof body.action !== 'string' || !['preparing', 'ready', 'delivered', 'cancelled'].includes(body.action)) return { error: 'invalid' };
      const written = await client.query('SELECT public.food_advance_item($1,$2,$3,$4,$5,$6,$7) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, itemId, body.action]);
      return { status: String(written.rows[0]?.result ?? 'invalid') };
    });
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (result.sent !== undefined) return respond(res, 200, { sent: Number(result.sent) });
    const status = String(result.status ?? '');
    if (status === 'updated' || status === 'removed' || status === 'advanced') return respond(res, 200, { status });
    if (status === 'not_found') return respond(res, 404, { code: 'NOT_FOUND' });
    if (status === 'forbidden') return respond(res, 403, { code: 'FORBIDDEN' });
    if (status === 'not_draft') return respond(res, 409, { code: 'ITEM_NOT_DRAFT' });
    if (status === 'invalid') return respond(res, 409, { code: 'ITEM_STATE_CONFLICT' });
    throw new Error('unexpected result');
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function sendSessionItems(req: ItemRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return itemMutation(req, res, service, trustedOrigin, 'send');
}

export async function updateSessionItem(req: ItemRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return itemMutation(req, res, service, trustedOrigin, 'update');
}

export async function removeSessionItem(req: ItemRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return itemMutation(req, res, service, trustedOrigin, 'remove');
}

export async function advanceSessionItem(req: ItemRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return itemMutation(req, res, service, trustedOrigin, 'advance');
}

export async function requestSessionBill(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, [])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const sessionRow = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!sessionRow) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_request_bill($1,$2,$3,$4,$5) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, { state: 'awaiting_bill', itemCents: Number(result.itemCents), feeCents: Number(result.feeCents), totalCents: Number(result.totalCents), serviceFeePercent: Number(result.serviceFeePercent), feeWaived: result.feeWaived === true, itemCount: Number(result.itemCount) });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function setSessionFeeWaiver(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['waived']) || typeof body.waived !== 'boolean') return respond(res, 400, { code: 'INVALID_INPUT' });
    const waived = body.waived;
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const sessionRow = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!sessionRow) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_set_session_fee_waiver($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, waived]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, { feeWaived: result.feeWaived === true, changed: result.changed === true });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function listKitchen(req: SessionRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req.params);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const items = (await client.query(`SELECT i.id, i.name, i.quantity, i.notes, i.state, i.sent_at AS "sentAt",
          t.id AS "tableId", t.name AS "tableName", t.area AS "tableArea", s.id AS "sessionId"
        FROM public.food_session_item i
        JOIN public.food_table_session s ON s.tenant_id=i.tenant_id AND s.company_id=i.company_id AND s.branch_id=i.branch_id AND s.id=i.session_id
        JOIN public.food_table t ON t.tenant_id=s.tenant_id AND t.company_id=s.company_id AND t.branch_id=s.branch_id AND t.id=s.table_id
        WHERE i.tenant_id=$1 AND i.company_id=$2 AND i.branch_id=$3 AND i.state IN ('sent','preparing','ready')
        ORDER BY CASE i.state WHEN 'sent' THEN 0 WHEN 'preparing' THEN 1 ELSE 2 END, i.sent_at NULLS LAST, t.name, i.id`, [scope.tenantId, scope.companyId, scope.branchId])).rows;
      return { items };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function closeFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['method'])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const method = typeof body.method === 'string' ? body.method : '';
    if (!['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher'].includes(method)) return respond(res, 400, { code: 'INVALID_METHOD' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const session = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!session) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_close_session($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, session.id, method]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result || typeof result.state !== 'string') return respond(res, 404, { code: 'NOT_FOUND' });
    if (result.error === 'empty_session') return respond(res, 409, { code: 'EMPTY_SESSION' });
    return respond(res, 200, { state: 'closed', amountCents: Number(result.amountCents), feeCents: Number(result.feeCents), method: result.method, replayed: result.replayed === true });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}

export async function transferFoodSession(req: TableRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    const tableId = req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    if (!onlyKeys(body, ['targetTableId'])) return respond(res, 400, { code: 'INVALID_INPUT' });
    const targetId = typeof body.targetTableId === 'string' ? body.targetTableId.toLowerCase() : '';
    if (!uuid.test(targetId) || targetId === tableId) return respond(res, 400, { code: 'INVALID_TARGET' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const session = (await client.query('SELECT id FROM public.food_table_session WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state <> \'closed\'', [scope.tenantId, scope.companyId, scope.branchId, tableId])).rows[0];
      if (!session) return { error: 'not_found' };
      const written = await client.query('SELECT public.food_transfer_session($1,$2,$3,$4,$5,$6) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, session.id, targetId]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    if (result.error === 'target_unavailable') return respond(res, 409, { code: 'TARGET_UNAVAILABLE', status: result.status });
    if (result.error === 'target_not_found') return respond(res, 404, { code: 'TARGET_NOT_FOUND' });
    return respond(res, 200, { state: 'transferred', tableId: targetId });
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res, mapped.status, { code: mapped.code });
    return fail(res, error);
  }
}
