import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import type { Pool } from 'pg';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Cursor = { tenantId: string; companyId: string; created: string; query: string };
type CompanyRow = { company_id: string; tenant_id: string; company_name: string; tenant_status: string; company_created_at: Date | null; company_cursor_created_at: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function respond(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function errorStatus(error: unknown): number {
  return error && typeof error === 'object' && 'code' in error ? error.code === '42501' ? 403 : ['22023', '22007', '22008'].includes(String(error.code)) ? 400 : 503 : 503;
}
function decodeCursor(value: string, query: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]{1,1600}$/.test(value)) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.toString('base64url') !== value) return null;
    const data: unknown = JSON.parse(bytes.toString('utf8'));
    if (!data || typeof data !== 'object' || !('tenantId' in data) || !('companyId' in data) || !('created' in data) || !('query' in data)) return null;
    if (typeof data.tenantId !== 'string' || !uuid.test(data.tenantId) || typeof data.companyId !== 'string' || !uuid.test(data.companyId) ||
        typeof data.created !== 'string' || !/^[0-9A-Za-z: .+\-]{1,64}$/.test(data.created) || data.query !== query) return null;
    return { tenantId: data.tenantId, companyId: data.companyId, created: data.created, query };
  } catch { return null; }
}

export async function companyDirectory(req: IncomingMessage, res: ServerResponse, service: Service, controlPool: Pool | null): Promise<void> {
  const access = await authorizePlatform(req, res, service, 'platform.companies.read');
  if (!access) return;
  if (!controlPool) return respond(res, 503, { code: 'UNAVAILABLE' });
  const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
  const query = (params.get('query') ?? '').trim();
  const rawLimit = params.get('limit') ?? '20';
  const rawCursor = params.get('cursor');
  const cursor = rawCursor === null ? null : decodeCursor(rawCursor, query);
  if (query.length > 100 || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(rawLimit) || (rawCursor !== null && !cursor)) return respond(res, 400, { code: 'INVALID_QUERY' });
  try {
    const limit = Number(rawLimit);
    const result = await controlPool.query<CompanyRow>('SELECT * FROM public.platform_company_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [
      access.session.user.id, access.session.session.id, access.grantId, access.mfaGeneration, access.roleState,
      query, cursor?.created ?? null, cursor?.tenantId ?? null, cursor?.companyId ?? null, limit + 1,
    ]);
    const page = result.rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = result.rows.length > limit && last ? Buffer.from(JSON.stringify({ tenantId:last.tenant_id, companyId:last.company_id, created:last.company_cursor_created_at, query })).toString('base64url') : null;
    const companies = page.map(row => ({ id: row.company_id, tenantId: row.tenant_id, name: row.company_name, tenantStatus: row.tenant_status, createdAt: row.company_created_at }));
    return respond(res, 200, { companies, nextCursor });
  } catch (error) { const status = errorStatus(error); return respond(res, status, { code: status === 403 ? 'FORBIDDEN' : status === 400 ? 'INVALID_QUERY' : 'UNAVAILABLE' }); }
}

export async function companyMetrics(req: IncomingMessage, res: ServerResponse, service: Service, controlPool: Pool | null): Promise<void> {
  const access = await authorizePlatform(req, res, service, 'platform.companies.read');
  if (!access) return;
  if (!controlPool) return respond(res, 503, { code: 'UNAVAILABLE' });
  try {
    const result = await controlPool.query<{ total: string }>('SELECT public.platform_company_total($1,$2,$3,$4,$5) AS total', [access.session.user.id, access.session.session.id, access.grantId, access.mfaGeneration, access.roleState]);
    if (!/^\d+$/.test(result.rows[0]?.total ?? '')) throw new Error('invalid total');
    return respond(res, 200, { totalCompanies: result.rows[0].total });
  } catch (error) { const status = errorStatus(error); return respond(res, status, { code: status === 403 ? 'FORBIDDEN' : 'UNAVAILABLE' }); }
}
