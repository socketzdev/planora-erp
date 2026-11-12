import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, requireFoodManager,isFoodWaiter } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
type CompanyRequest = IncomingMessage & { params: { tenantId: string; companyId: string } };
type TableRow = { id: string; name: string; area: string; capacity: number | null; status: 'free' | 'occupied' | 'awaiting_bill' | 'cleaning' | 'blocked'; session: { id: string; state: string; openedAt: string; partySize: number | null; items: number; itemCents: number; feeCents: number; totalCents: number } | null };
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
      if (!await checkFoodResource(client, tenantId, companyId, branchId, 'table')) return null;
      const rows = (await client.query<TableRow>(`SELECT t.id,t.name,t.area,t.capacity,t.status,
        (SELECT jsonb_build_object('id', s.id, 'state', s.state, 'openedAt', s.opened_at, 'partySize', s.party_size,
            'items', (SELECT COUNT(*) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'itemCents', (SELECT COALESCE(SUM(i.unit_price_cents * i.quantity),0) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'feeCents', (SELECT (COALESCE(SUM(i.unit_price_cents * i.quantity),0) * (CASE WHEN s.fee_waived THEN 0 ELSE COALESCE(s.bill_fee_percent,(SELECT cfg.service_fee_percent FROM public.food_branch_config cfg WHERE cfg.tenant_id=s.tenant_id AND cfg.company_id=s.company_id AND cfg.branch_id=s.branch_id),0) END) + 50) / 100 FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'totalCents', (SELECT COALESCE(SUM(i.unit_price_cents * i.quantity),0) + (COALESCE(SUM(i.unit_price_cents * i.quantity),0) * (CASE WHEN s.fee_waived THEN 0 ELSE COALESCE(s.bill_fee_percent,(SELECT cfg.service_fee_percent FROM public.food_branch_config cfg WHERE cfg.tenant_id=s.tenant_id AND cfg.company_id=s.company_id AND cfg.branch_id=s.branch_id),0) END) + 50) / 100 FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'))
          FROM public.food_table_session s
          WHERE s.tenant_id=t.tenant_id AND s.company_id=t.company_id AND s.branch_id=t.branch_id AND s.table_id=t.id AND s.state<>'closed'
          ORDER BY s.opened_at DESC LIMIT 1) AS session
        FROM public.food_table t
        WHERE t.tenant_id=$1 AND t.company_id=$2 AND t.branch_id=$3 AND ($4::uuid IS NULL OR t.id>$4::uuid)
        ORDER BY t.id LIMIT $5`, [tenantId, companyId, branchId, cursor, pageSize + 1])).rows;
      const canManage = (await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [tenantId, companyId, branchId, identity.userId, 'manage'])).rowCount === 1;
      const waiter = await isFoodWaiter(client,tenantId,companyId);
      const canServe = waiter ? (await client.query('SELECT 1 FROM public.food_staff_assignment WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND role=$5', [tenantId,companyId,branchId,identity.userId,'waiter'])).rowCount===1 : canManage;
      const tables = rows.slice(0, pageSize);
      return { tables, canManage:canManage && !waiter,canServe, nextCursor: rows.length > pageSize ? tables[tables.length - 1].id : null };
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
      if (!await checkFoodResource(client, tenantId, companyId, branchId, 'table')) return null;
      await requireFoodManager(client,tenantId,companyId,branchId);
      const permission = await client.query<{ allowed: boolean }>('SELECT public.food_lock_table_manage($1,$2,$3) AS allowed', [tenantId, companyId, branchId]);
      if (!permission.rows[0]?.allowed) throw new TenantAccessError(403, 'FORBIDDEN');
      const inserted = await client.query<TableRow>(`INSERT INTO public.food_table (tenant_id,company_id,branch_id,name,area,capacity,created_by,request_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT ON CONSTRAINT food_table_request_unique DO NOTHING RETURNING id,name,area,capacity,status,NULL::jsonb AS session`, [tenantId, companyId, branchId, table.name, table.area, table.capacity, identity.userId, key.toLowerCase()]);
      if (inserted.rows[0]) return { table: inserted.rows[0], replayed: false };
      const original = (await client.query<TableRow>(`SELECT id,name,area,capacity,status,
        (SELECT jsonb_build_object('id', s.id, 'state', s.state, 'openedAt', s.opened_at, 'partySize', s.party_size,
            'items', (SELECT COUNT(*) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'itemCents', (SELECT COALESCE(SUM(i.unit_price_cents * i.quantity),0) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'feeCents', (SELECT (COALESCE(SUM(i.unit_price_cents * i.quantity),0) * (CASE WHEN s.fee_waived THEN 0 ELSE COALESCE(s.bill_fee_percent,(SELECT cfg.service_fee_percent FROM public.food_branch_config cfg WHERE cfg.tenant_id=s.tenant_id AND cfg.company_id=s.company_id AND cfg.branch_id=s.branch_id),0) END) + 50) / 100 FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),
            'totalCents', (SELECT COALESCE(SUM(i.unit_price_cents * i.quantity),0) + (COALESCE(SUM(i.unit_price_cents * i.quantity),0) * (CASE WHEN s.fee_waived THEN 0 ELSE COALESCE(s.bill_fee_percent,(SELECT cfg.service_fee_percent FROM public.food_branch_config cfg WHERE cfg.tenant_id=s.tenant_id AND cfg.company_id=s.company_id AND cfg.branch_id=s.branch_id),0) END) + 50) / 100 FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'))
          FROM public.food_table_session s
          WHERE s.tenant_id=food_table.tenant_id AND s.company_id=food_table.company_id AND s.branch_id=food_table.branch_id AND s.table_id=food_table.id AND s.state<>'closed'
          ORDER BY s.opened_at DESC LIMIT 1) AS session
        FROM public.food_table WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5`, [tenantId, companyId, branchId, identity.userId, key.toLowerCase()])).rows[0];
      if (!original || original.name !== table.name || original.area !== table.area || original.capacity !== table.capacity) throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      return { table: original, replayed: true };
    });
    return result ? respond(res, result.replayed ? 200 : 201, result) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return respond(res, 409, { code: 'TABLE_CONFLICT' });
    return fail(res, error);
  }
}



export async function foodSummary(req: CompanyRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const data = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkFoodResource(client, tenantId, companyId, null, 'company')) return null;
      const result = await client.query<{ tables: number; occupied: number; awaitingBill: number; free: number; cleaning: number; blocked: number }>(`SELECT
        COUNT(*)::int AS tables,
        COUNT(*) FILTER (WHERE status = 'occupied')::int AS occupied,
        COUNT(*) FILTER (WHERE status = 'awaiting_bill')::int AS "awaitingBill",
        COUNT(*) FILTER (WHERE status = 'free')::int AS free,
        COUNT(*) FILTER (WHERE status = 'cleaning')::int AS cleaning,
        COUNT(*) FILTER (WHERE status = 'blocked')::int AS blocked
        FROM public.food_table WHERE tenant_id=$1 AND company_id=$2`, [tenantId, companyId]);
      // Faturamento do dia usa o fuso da empresa; nenhum valor é estimado.
      const zone = (await client.query<{ timezone: string }>('SELECT public.food_company_timezone($1,$2) AS timezone', [tenantId, companyId])).rows[0]?.timezone;
      const payments = await client.query<{ todayRevenueCents: string; todayOrders: number; todayTicketCents: string }>(`SELECT
          COALESCE(SUM(p.amount_cents),0)::bigint AS "todayRevenueCents",
          COUNT(*)::int AS "todayOrders",
          COALESCE(ROUND(AVG(p.amount_cents)),0)::bigint AS "todayTicketCents"
        FROM (
          SELECT tenant_id,company_id,amount_cents,created_at FROM public.food_payment
          UNION ALL
          SELECT tenant_id,company_id,amount_cents,created_at FROM public.food_pos_sale
        ) p
        WHERE p.tenant_id=$1 AND p.company_id=$2
          AND (p.created_at AT TIME ZONE $3)::date = (clock_timestamp() AT TIME ZONE $3)::date`, [tenantId, companyId, zone ?? 'America/Sao_Paulo']);
      const paid = payments.rows[0];
      return { ...result.rows[0], todayRevenueCents: Number(paid?.todayRevenueCents ?? 0), todayOrders: Number(paid?.todayOrders ?? 0), todayTicketCents: Number(paid?.todayTicketCents ?? 0) };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
