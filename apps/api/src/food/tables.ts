import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PoolClient } from 'pg';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
type TableRow = { id: string; name: string; area: string; capacity: number | null };
type TableInput = { name: string; area: string; capacity: number | null };
const pageSize = 100;

function validate(input: unknown): TableInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !['name', 'area', 'capacity'].includes(key))) return null;
  if (typeof value.name !== 'string' || typeof value.area !== 'string') return null;
  const name = value.name.trim(), area = value.area.trim(), capacity = value.capacity ?? null;
  if (!name || name.length > 60 || !area || area.length > 60 || /[\u0000-\u001f\u007f]/.test(name + area)) return null;
  if (capacity !== null && (typeof capacity !== 'number' || !Number.isInteger(capacity) || capacity < 1 || capacity > 30)) return null;
  return { name, area, capacity };
}

async function checkTables(client: PoolClient, tenantId: string, companyId: string, branchId: string): Promise<boolean> {
  await client.query('LOCK TABLE public.food_table,public.food_table_permission IN ACCESS SHARE MODE NOWAIT');
  const security = await client.query<{ safe: boolean }>(`SELECT count(*)=2 AS safe FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND c.relrowsecurity AND c.relforcerowsecurity
      AND NOT pg_has_role(current_user,c.relowner,'MEMBER') AND has_table_privilege(current_user,c.oid,'SELECT')
      AND NOT has_table_privilege(current_user,c.oid,'UPDATE, DELETE, TRUNCATE')
      AND (c.relname='food_table' OR NOT has_table_privilege(current_user,c.oid,'INSERT'))`, [['food_table', 'food_table_permission']]);
  if (!security.rows[0]?.safe) throw new Error('Configuração de mesas insegura.');
  const result = await client.query<{ allowed: boolean }>('SELECT public.food_company_enabled($1,$2) AND EXISTS (SELECT 1 FROM public.branch WHERE tenant_id=$1 AND company_id=$2 AND id=$3) AS allowed', [tenantId, companyId, branchId]);
  return result.rows[0]?.allowed === true;
}

export async function listFoodTables(req: Request, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase(), branchId = req.params.branchId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId) || !uuid.test(branchId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('cursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const data = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkTables(client, tenantId, companyId, branchId)) return null;
      const rows = (await client.query<TableRow>('SELECT id,name,area,capacity FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND ($4::uuid IS NULL OR id>$4::uuid) ORDER BY id LIMIT $5', [tenantId, companyId, branchId, cursor, pageSize + 1])).rows;
      const canManage = (await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [tenantId, companyId, branchId, identity.userId, 'manage'])).rowCount === 1;
      const tables = rows.slice(0, pageSize);
      return { tables, canManage, nextCursor: rows.length > pageSize ? tables[tables.length - 1].id : null };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function createFoodTable(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase(), branchId = req.params.branchId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId) || !uuid.test(branchId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); }
    if (!await prepareAuthBody(req, res)) return;
    let input: unknown;
    try { input = JSON.parse((req as Request & { body: string }).body) as unknown; }
    catch { return respond(res, 400, { code: 'INVALID_JSON' }); }
    const table = validate(input);
    if (!table) return respond(res, 400, { code: 'INVALID_TABLE' });
    const result = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkTables(client, tenantId, companyId, branchId)) return null;
      const permission = await client.query<{ allowed: boolean }>('SELECT public.food_lock_table_manage($1,$2,$3) AS allowed', [tenantId, companyId, branchId]);
      if (!permission.rows[0]?.allowed) throw new TenantAccessError(403, 'FORBIDDEN');
      const inserted = await client.query<TableRow>(`INSERT INTO public.food_table (tenant_id,company_id,branch_id,name,area,capacity,created_by,request_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_table_request_unique DO NOTHING RETURNING id,name,area,capacity`, [tenantId, companyId, branchId, table.name, table.area, table.capacity, identity.userId, key.toLowerCase()]);
      if (inserted.rows[0]) return { table: inserted.rows[0], replayed: false };
      const original = (await client.query<TableRow>('SELECT id,name,area,capacity FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5', [tenantId, companyId, branchId, identity.userId, key.toLowerCase()])).rows[0];
      if (!original || original.name !== table.name || original.area !== table.area || original.capacity !== table.capacity) throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      return { table: original, replayed: true };
    });
    return result ? respond(res, result.replayed ? 200 : 201, result) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return respond(res, 409, { code: 'TABLE_CONFLICT' });
    return fail(res, error);
  }
}
