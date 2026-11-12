import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, requireFoodManager } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type ConfigRequest = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };

function ids(params: ConfigRequest['params']) {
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

// Leitura: qualquer membro autorizado da unidade consulta a taxa configurada.
export async function getFoodConfig(req: ConfigRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req.params);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      const row = await client.query<{ serviceFeePercent: number }>(`SELECT COALESCE(c.service_fee_percent, 0)::int AS "serviceFeePercent"
        FROM public.branch b
        LEFT JOIN public.food_branch_config c ON c.tenant_id = b.tenant_id AND c.company_id = b.company_id AND c.branch_id = b.id
        WHERE b.tenant_id = $1 AND b.company_id = $2 AND b.id = $3`, [scope.tenantId, scope.companyId, scope.branchId]);
      if (!row.rowCount) return null;
      const manage = await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [scope.tenantId, scope.companyId, scope.branchId, identity.userId, 'manage']);
      return { serviceFeePercent: Number(row.rows[0].serviceFeePercent), canManage: manage.rowCount === 1 };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

// Escrita: apenas quem tem permissão de gerenciamento na unidade (a função SQL recusa o resto).
export async function setFoodConfig(req: ConfigRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const scope = ids(req.params);
    if (!scope) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    const body = await readJson(req, res);
    if (!body) return;
    const percent = body.serviceFeePercent;
    if (Object.keys(body).length !== 1 || typeof percent !== 'number' || !Number.isInteger(percent) || percent < 0 || percent > 20) {
      return respond(res, 400, { code: 'INVALID_CONFIG' });
    }
    const result = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const written = await client.query('SELECT public.food_set_service_fee($1,$2,$3,$4) AS result', [scope.tenantId, scope.companyId, scope.branchId, percent]);
      return (written.rows[0]?.result as Record<string, unknown> | null | undefined) ?? null;
    });
    if (result && result.error === 'forbidden') return respond(res, 403, { code: 'FORBIDDEN' });
    if (!result) return respond(res, 404, { code: 'NOT_FOUND' });
    return respond(res, 200, { serviceFeePercent: Number(result.serviceFeePercent) });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
    if (code === '22023') return respond(res, 400, { code: 'INVALID_CONFIG' });
    return fail(res, error);
  }
}
