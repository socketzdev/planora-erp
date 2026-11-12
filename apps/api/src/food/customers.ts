import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string; customerId: string } };
type Customer = { id: string; name: string; phone: string; notes: string };
type CustomerInput = Omit<Customer, 'id'>;
const pageSize = 100;

function ids(req: IncomingMessage) {
  const params = (req as Request).params;
  const tenantId = params.tenantId.toLowerCase(), companyId = params.companyId.toLowerCase(), branchId = params.branchId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) && uuid.test(branchId) ? { tenantId, companyId, branchId } : null;
}

function validate(input: unknown): CustomerInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !['name', 'phone', 'notes'].includes(key))) return null;
  if (typeof value.name !== 'string' || typeof value.phone !== 'string' || typeof value.notes !== 'string') return null;
  const name = value.name.trim(), notes = value.notes.trim();
  const phone = value.phone.replace(/\D/g, '');
  if (!name || name.length > 100 || notes.length > 200 || /[\u0000-\u001f\u007f]/.test(name + notes)) return null;
  if (phone !== '' && !/^\d{8,13}$/.test(phone)) return null;
  return { name, phone, notes };
}

async function readBody(req: Request, res: ServerResponse): Promise<unknown | undefined> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    req.resume(); respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); return undefined;
  }
  if (!await prepareAuthBody(req, res)) return undefined;
  try { return JSON.parse((req as unknown as { body: string }).body) as unknown; } catch { respond(res, 400, { code: 'INVALID_JSON' }); return undefined; }
}

export async function listFoodCustomers(req: Request, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const search = params.get('query') ?? '';
    const cursor = params.get('cursor');
    if (search.length > 60 || /[\u0000-\u001f\u007f]/.test(search)) return respond(res, 400, { code: 'INVALID_QUERY' });
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'customer')) return null;
      const rows = (await client.query<Customer>(`SELECT id,name,phone,notes FROM public.food_customer
        WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3
          AND ($4='' OR name ILIKE '%'||$4||'%' OR phone LIKE '%'||$4||'%')
          AND ($5::uuid IS NULL OR id>$5::uuid)
        ORDER BY id LIMIT $6`, [scope.tenantId, scope.companyId, scope.branchId, search.trim(), cursor, pageSize + 1])).rows;
      const canManage = (await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [scope.tenantId, scope.companyId, scope.branchId, identity.userId, 'manage'])).rowCount === 1;
      const customers = rows.slice(0, pageSize);
      return { customers, canManage, nextCursor: rows.length > pageSize ? customers[customers.length - 1].id : null };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function createFoodCustomer(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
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
    const customer = validate(input);
    if (!customer) return respond(res, 400, { code: 'INVALID_CUSTOMER' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'customer')) return null;
      const permission = await client.query<{ allowed: boolean }>('SELECT public.food_lock_service_manage($1,$2,$3) AS allowed', [scope.tenantId, scope.companyId, scope.branchId]);
      if (!permission.rows[0]?.allowed) throw new TenantAccessError(403, 'FORBIDDEN');
      const inserted = await client.query<Customer>(`INSERT INTO public.food_customer (tenant_id,company_id,branch_id,name,phone,notes,created_by,request_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_customer_request_unique DO NOTHING
        RETURNING id,name,phone,notes`, [scope.tenantId, scope.companyId, scope.branchId, customer.name, customer.phone, customer.notes, identity.userId, key.toLowerCase()]);
      if (inserted.rows[0]) return { customer: inserted.rows[0], replayed: false };
      const original = (await client.query<Customer>('SELECT id,name,phone,notes FROM public.food_customer WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5', [scope.tenantId, scope.companyId, scope.branchId, identity.userId, key.toLowerCase()])).rows[0];
      if (!original || original.name !== customer.name || original.phone !== customer.phone || original.notes !== customer.notes) throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      return { customer: original, replayed: true };
    });
    return result ? respond(res, result.replayed ? 200 : 201, result) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function updateFoodCustomer(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req);
    const customerId = req.params.customerId.toLowerCase();
    if (!scope || !uuid.test(customerId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const input = await readBody(req, res);
    if (input === undefined) return;
    const customer = validate(input);
    if (!customer) return respond(res, 400, { code: 'INVALID_CUSTOMER' });
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'customer')) return null;
      const written = await client.query<{ result: Record<string, unknown> }>('SELECT public.food_update_customer($1,$2,$3,$4,$5,$6,$7) AS result',
        [scope.tenantId, scope.companyId, scope.branchId, customerId, customer.name, customer.phone, customer.notes]);
      const row = written.rows[0]?.result;
      if (!row) return null;
      if (row.error === 'forbidden') throw new TenantAccessError(403, 'FORBIDDEN');
      if (row.error === 'not_found') return null;
      return { id: String(row.id), name: String(row.name), phone: String(row.phone), notes: String(row.notes) };
    });
    return result ? respond(res, 200, { customer: result }) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
