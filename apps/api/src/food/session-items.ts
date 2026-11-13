import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, isFoodWaiter } from './access';
import type { Service, TableRequest, ItemRequest } from './session-shared';
import { notesPattern, ids, readJson, onlyKeys, mapWrite, sqlError } from './session-shared';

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
      // Garçom registra pedidos e entregas; não controla estados antigos do KDS
      // e não cancela uma comanda já encaminhada à impressora.
      if(await isFoodWaiter(client,scope.tenantId,scope.companyId) &&
         (body.action==='preparing'||body.action==='ready'||body.action==='cancelled')) return { error:'forbidden' };
      const written = await client.query('SELECT public.food_advance_item($1,$2,$3,$4,$5,$6,$7) AS result', [scope.tenantId, scope.companyId, scope.branchId, tableId, sessionRow.id, itemId, body.action]);
      return { status: String(written.rows[0]?.result ?? 'invalid') };
    });
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    const mapped = mapWrite(result);
    if (mapped) return respond(res, mapped.status, mapped.body);
    if (result.sent !== undefined) return respond(res, 200, { sent: Number(result.sent), printJobId: result.printJobId ?? null });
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
