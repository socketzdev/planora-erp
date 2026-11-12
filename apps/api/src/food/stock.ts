import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string; itemId: string } };
type StockItem = { id: string; name: string; unit: string; quantity: number; minQuantity: number };
type StockInput = Omit<StockItem, 'id'>;
const units = new Set(['un', 'kg', 'g', 'l', 'ml']);
const reasons = new Set(['compra', 'consumo', 'perda', 'ajuste']);
const pageSize = 100;

function ids(req: IncomingMessage) {
  const params = (req as Request).params;
  const tenantId = params.tenantId.toLowerCase(), companyId = params.companyId.toLowerCase(), branchId = params.branchId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) && uuid.test(branchId) ? { tenantId, companyId, branchId } : null;
}

function amount(value: unknown, allowNegative = false): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (!allowNegative && value < 0) return null;
  if (Math.abs(value) > 1_000_000) return null;
  const scaled = value * 1000;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6 ? value : null;
}

function validate(input: unknown): StockInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !['name', 'unit', 'quantity', 'minQuantity'].includes(key))) return null;
  if (typeof value.name !== 'string' || typeof value.unit !== 'string') return null;
  const name = value.name.trim();
  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name) || !units.has(value.unit)) return null;
  const quantity = amount(value.quantity), minQuantity = amount(value.minQuantity);
  if (quantity === null || minQuantity === null) return null;
  return { name, unit: value.unit, quantity, minQuantity };
}

async function readBody(req: Request, res: ServerResponse): Promise<unknown | undefined> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    req.resume(); respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); return undefined;
  }
  if (!await prepareAuthBody(req, res)) return undefined;
  try { return JSON.parse((req as unknown as { body: string }).body) as unknown; } catch { respond(res, 400, { code: 'INVALID_JSON' }); return undefined; }
}

const item = (row: Record<string, unknown>): StockItem => ({
  id: String(row.id), name: String(row.name), unit: String(row.unit),
  quantity: Number(row.quantity), minQuantity: Number(row.minQuantity),
});

export async function listFoodStock(req: Request, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('cursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'stock')) return null;
      const rows = (await client.query<Record<string, unknown>>(`SELECT id,name,unit,quantity,min_quantity AS "minQuantity" FROM public.food_stock_item
        WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND ($4::uuid IS NULL OR id>$4::uuid)
        ORDER BY id LIMIT $5`, [scope.tenantId, scope.companyId, scope.branchId, cursor, pageSize + 1])).rows;
      const canManage = (await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [scope.tenantId, scope.companyId, scope.branchId, identity.userId, 'manage'])).rowCount === 1;
      const items = rows.slice(0, pageSize).map(item);
      return { items, canManage, nextCursor: rows.length > pageSize ? items[items.length - 1].id : null };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function createFoodStockItem(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req);
    if (!scope) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    const input = await readBody(req, res);
    if (input === undefined) return;
    const stock = validate(input);
    if (!stock) return respond(res, 400, { code: 'INVALID_ITEM' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'stock')) return null;
      const permission = await client.query<{ allowed: boolean }>('SELECT public.food_lock_service_manage($1,$2,$3) AS allowed', [scope.tenantId, scope.companyId, scope.branchId]);
      if (!permission.rows[0]?.allowed) throw new TenantAccessError(403, 'FORBIDDEN');
      const inserted = await client.query<Record<string, unknown>>(`INSERT INTO public.food_stock_item (tenant_id,company_id,branch_id,name,unit,quantity,min_quantity,created_by,request_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_stock_item_request_unique DO NOTHING
        RETURNING id,name,unit,quantity,min_quantity AS "minQuantity"`, [scope.tenantId, scope.companyId, scope.branchId, stock.name, stock.unit, stock.quantity, stock.minQuantity, identity.userId, key.toLowerCase()]);
      if (inserted.rows[0]) return { item: item(inserted.rows[0]), replayed: false };
      const original = (await client.query<Record<string, unknown>>('SELECT id,name,unit,quantity,min_quantity AS "minQuantity" FROM public.food_stock_item WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5', [scope.tenantId, scope.companyId, scope.branchId, identity.userId, key.toLowerCase()])).rows[0];
      if (!original || original.name !== stock.name || original.unit !== stock.unit || Number(original.quantity) !== stock.quantity || Number(original.minQuantity) !== stock.minQuantity) throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      return { item: item(original), replayed: true };
    });
    return result ? respond(res, result.replayed ? 200 : 201, result) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return respond(res, 409, { code: 'ITEM_CONFLICT' });
    return fail(res, error);
  }
}

export async function adjustFoodStock(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req);
    const itemId = req.params.itemId.toLowerCase();
    if (!scope || !uuid.test(itemId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    const input = await readBody(req, res);
    if (input === undefined) return;
    if (!input || typeof input !== 'object' || Array.isArray(input)) return respond(res, 400, { code: 'INVALID_ADJUSTMENT' });
    const value = input as Record<string, unknown>;
    if (Object.keys(value).some(key => !['delta', 'reason', 'note'].includes(key))) return respond(res, 400, { code: 'INVALID_ADJUSTMENT' });
    const delta = amount(value.delta, true);
    const reason = typeof value.reason === 'string' && reasons.has(value.reason) ? value.reason : null;
    const note = typeof value.note === 'string' ? value.note.trim() : '';
    if (delta === null || delta === 0 || !reason || note.length > 120 || /[\u0000-\u001f\u007f]/.test(note)) return respond(res, 400, { code: 'INVALID_ADJUSTMENT' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'stock')) return null;
      const written = await client.query<{ result: Record<string, unknown> }>('SELECT public.food_adjust_stock($1,$2,$3,$4,$5,$6,$7,$8) AS result',
        [scope.tenantId, scope.companyId, scope.branchId, itemId, delta, reason, note, key.toLowerCase()]);
      const row = written.rows[0]?.result;
      if (!row) return null;
      if (row.error === 'forbidden') throw new TenantAccessError(403, 'FORBIDDEN');
      if (row.error === 'not_found') return null;
      if (row.error === 'insufficient') throw new TenantAccessError(409, 'INSUFFICIENT_STOCK');
      if (row.error === 'idempotency_conflict') throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      if (row.error) throw new TenantAccessError(400, 'INVALID_ADJUSTMENT');
      return item(row);
    });
    return result ? respond(res, 200, { item: result }) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
