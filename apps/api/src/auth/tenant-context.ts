import type { IncomingMessage, ServerResponse } from 'node:http';
import { fromNodeHeaders } from 'better-auth/node';
import type { Pool, PoolClient } from 'pg';
import type { createAuth } from './auth';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type TenantRequest = IncomingMessage & { params: { tenantId: string } };
type BranchRequest = IncomingMessage & { params: { tenantId: string; companyId: string } };
type Tenant = { id: string; name: string };
type Branch = { id: string; name: string };
type Company = { id: string; name: string; branches: Branch[] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSize = 100;

function respond(res: ServerResponse, status: number, value: object): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value));
}

async function userFor(req: IncomingMessage, res: ServerResponse, service: Service): Promise<string | null> {
  if (!req.headers.cookie) return null;
  const result = await service.auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true });
  const cookies = result.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  return result.response?.user.id ?? null;
}

// The only caller supplying userId is the authenticated server session. Values are
// local to this transaction so a reused pool connection never retains a context.
async function withContext<T>(pool: Pool, userId: string, tenantId: string, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let started = false; let discard = false;
  try {
    // Erase any session-level values left by unrelated code before a local context is installed.
    await client.query("SELECT set_config('planora.user_id', '', false), set_config('planora.tenant_id', '', false)");
    await client.query('BEGIN READ ONLY'); started = true;
    await client.query('LOCK TABLE public.tenant, public.tenant_membership, public.company, public.branch, public.membership_company_scope, public.membership_branch_scope IN ACCESS SHARE MODE NOWAIT');
    const check = await client.query<{ safe: boolean }>(`SELECT current_user = 'planora_runtime' AND session_user = 'planora_runtime' AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND NOT pg_has_role(current_user, 'planora_migration', 'MEMBER')
      AND NOT EXISTS (SELECT 1 FROM pg_roles elevated WHERE (elevated.rolsuper OR elevated.rolbypassrls) AND pg_has_role(current_user, elevated.oid, 'MEMBER'))
      AND (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname = ANY($1::text[])
          AND c.relrowsecurity AND c.relforcerowsecurity
          AND NOT pg_has_role(current_user, c.relowner, 'MEMBER')
          AND NOT has_table_privilege(current_user, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')) = 6 AS safe
      FROM pg_roles r WHERE r.rolname=current_user`, [['tenant', 'tenant_membership', 'company', 'branch', 'membership_company_scope', 'membership_branch_scope']]);
    if (!check.rows[0]?.safe) throw new Error('A conexão de tenant requer o papel restrito de runtime e RLS ativo.');
    await client.query("SELECT set_config('planora.user_id', $1, true), set_config('planora.tenant_id', $2, true)", [userId, tenantId]);
    const result = await action(client);
    await client.query('COMMIT'); started = false;
    return result;
  } catch (error) {
    if (started) { try { await client.query('ROLLBACK'); } catch { discard = true; } }
    else discard = true;
    throw error;
  } finally { client.release(discard); }
}

export async function tenantList(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  try {
    const userId = await userFor(req, res, service);
    if (!userId) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('cursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const rows = await withContext(service.pool, userId, '', async client => (await client.query<Tenant>(
      'SELECT id, name FROM public.tenant WHERE ($1::uuid IS NULL OR id > $1::uuid) ORDER BY id LIMIT $2', [cursor, pageSize + 1],
    )).rows);
    const tenants = rows.slice(0, pageSize);
    return respond(res, 200, { tenants, nextCursor: rows.length > pageSize ? tenants[tenants.length - 1].id : null });
  } catch { return respond(res, 503, { code: 'UNAVAILABLE' }); }
}

export async function tenantContext(req: TenantRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const userId = await userFor(req, res, service);
    if (!userId) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const tenantId = req.params.tenantId.toLowerCase();
    if (!uuid.test(tenantId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('companyCursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const context = await withContext(service.pool, userId, tenantId, async client => {
      const tenant = (await client.query<Tenant>('SELECT id, name FROM public.tenant WHERE id=$1', [tenantId])).rows[0];
      if (!tenant) return null;
      const companies = (await client.query<Company>(`SELECT c.id, c.name,
        COALESCE((SELECT json_agg(json_build_object('id', b.id, 'name', b.name) ORDER BY b.id)
          FROM (SELECT id, name FROM public.branch WHERE tenant_id=c.tenant_id AND company_id=c.id ORDER BY id LIMIT $2) b), '[]'::json) AS branches
        FROM public.company c WHERE c.tenant_id=$1 AND ($3::uuid IS NULL OR c.id > $3::uuid) ORDER BY c.id LIMIT $2`, [tenantId, pageSize + 1, cursor])).rows;
      const page = companies.slice(0, pageSize).map(company => {
        const branches = company.branches.slice(0, pageSize);
        return { ...company, branches, nextBranchCursor: company.branches.length > pageSize ? branches[branches.length - 1].id : null };
      });
      return { tenant, companies: page, nextCompanyCursor: companies.length > pageSize ? page[page.length - 1].id : null };
    });
    if (!context) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, context);
  } catch { return respond(res, 503, { code: 'UNAVAILABLE' }); }
}

export async function tenantBranches(req: BranchRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const userId = await userFor(req, res, service);
    if (!userId) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const tenantId = req.params.tenantId.toLowerCase(); const companyId = req.params.companyId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('cursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const result = await withContext(service.pool, userId, tenantId, async client => {
      const company = (await client.query<Company>('SELECT id, name FROM public.company WHERE tenant_id=$1 AND id=$2', [tenantId, companyId])).rows[0];
      if (!company) return null;
      const rows = (await client.query<Branch>('SELECT id, name FROM public.branch WHERE tenant_id=$1 AND company_id=$2 AND ($3::uuid IS NULL OR id > $3::uuid) ORDER BY id LIMIT $4', [tenantId, companyId, cursor, pageSize + 1])).rows;
      const branches = rows.slice(0, pageSize);
      return { branches, nextCursor: rows.length > pageSize ? branches[branches.length - 1].id : null };
    });
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, result);
  } catch { return respond(res, 503, { code: 'UNAVAILABLE' }); }
}
