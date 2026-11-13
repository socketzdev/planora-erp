import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type CompanyRequest = IncomingMessage & { params: { tenantId: string; companyId: string } };

const methods = new Set(['cash', 'pix', 'card_credit', 'card_debit', 'meal_voucher', 'mixed']);

function ids(req: CompanyRequest) {
  const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) ? { tenantId, companyId } : null;
}

export function feeFor(itemCents: number, percent: number, waived: boolean) {
  return waived ? 0 : Math.floor((itemCents * percent + 50) / 100);
}

async function timezone(client: { query: (text: string, values?: unknown[]) => Promise<{ rows: { timezone?: string }[] }> }, tenantId: string, companyId: string) {
  const zone = (await client.query('SELECT public.food_company_timezone($1,$2) AS timezone', [tenantId, companyId])).rows[0]?.timezone;
  return zone ?? 'America/Sao_Paulo';
}

function intParam(req: IncomingMessage, name: string, fallback: number, max: number) {
  const raw = new URL(req.url ?? '/', 'http://localhost').searchParams.get(name);
  if (raw === null) return fallback;
  if (!/^\d{1,3}$/.test(raw)) return null;
  const value = Number(raw);
  return value >= 1 && value <= max ? value : null;
}
const daysParam = (req: IncomingMessage, fallback = 30) => intParam(req, 'days', fallback, 365);

export async function listFoodOrders(req: CompanyRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const limit = intParam(req, 'limit', 50, 200);
    if (limit === null) return respond(res, 400, { code: 'INVALID_QUERY' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, null, 'report')) return null;
      const rows = (await client.query<Record<string, unknown>>(`SELECT s.id, s.state, s.opened_at AS "openedAt", s.closed_at AS "closedAt", s.party_size AS "partySize",
          s.fee_waived AS "feeWaived", t.name AS "tableName", t.area, b.name AS "branchName",
          COALESCE((SELECT SUM(i.unit_price_cents*i.quantity)::bigint FROM public.food_session_item i
            WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'),0) AS "itemCents",
          COALESCE((SELECT c.service_fee_percent FROM public.food_branch_config c
            WHERE c.tenant_id=s.tenant_id AND c.company_id=s.company_id AND c.branch_id=s.branch_id),0)::int AS "serviceFeePercent",
          p.method, p.amount_cents AS "paymentCents", p.fee_cents AS "paidFeeCents"
        FROM public.food_table_session s
        JOIN public.food_table t ON t.tenant_id=s.tenant_id AND t.company_id=s.company_id AND t.branch_id=s.branch_id AND t.id=s.table_id
        JOIN public.branch b ON b.tenant_id=s.tenant_id AND b.company_id=s.company_id AND b.id=s.branch_id
        LEFT JOIN public.food_payment p ON p.tenant_id=s.tenant_id AND p.company_id=s.company_id AND p.branch_id=s.branch_id AND p.session_id=s.id
        WHERE s.tenant_id=$1 AND s.company_id=$2
        ORDER BY (s.state <> 'closed') DESC, s.opened_at DESC LIMIT $3`, [scope.tenantId, scope.companyId, limit])).rows;
      const orders = rows.map(row => {
        const itemCents = Number(row.itemCents), percent = Number(row.serviceFeePercent), waived = row.feeWaived === true;
        const closed = row.state === 'closed';
        // Para contas encerradas, a taxa REAL paga tem prioridade sobre a configuração atual da unidade.
        const feeCents = closed && row.paidFeeCents !== null ? Number(row.paidFeeCents) : feeFor(itemCents, percent, waived);
        return {
          id: row.id, state: row.state, openedAt: row.openedAt, closedAt: row.closedAt, partySize: row.partySize,
          tableName: row.tableName, area: row.area, branchName: row.branchName,
          itemCents, serviceFeePercent: closed ? null : percent, feeWaived: waived, feeCents,
          totalCents: closed && row.paymentCents !== null ? Number(row.paymentCents) : itemCents + feeCents,
          method: row.method && methods.has(String(row.method)) ? String(row.method) : null,
        };
      });
      const counterRows = (await client.query<Record<string, unknown>>(`SELECT pos.id, pos.created_at AS "openedAt",
          pos.amount_cents AS "totalCents", pos.method, b.name AS "branchName"
        FROM public.food_pos_sale pos
        JOIN public.branch b ON b.tenant_id=pos.tenant_id AND b.company_id=pos.company_id AND b.id=pos.branch_id
        WHERE pos.tenant_id=$1 AND pos.company_id=$2 ORDER BY pos.created_at DESC LIMIT $3`,
        [scope.tenantId,scope.companyId,limit])).rows;
      for (const row of counterRows) {
        orders.push({
          id: row.id, state: 'closed', openedAt: row.openedAt, closedAt: row.openedAt, partySize: null,
          tableName: 'Balcão', area: 'Balcão', branchName: row.branchName, itemCents: Number(row.totalCents),
          serviceFeePercent: null, feeWaived: false, feeCents: 0, totalCents: Number(row.totalCents),
          method: row.method && methods.has(String(row.method)) ? String(row.method) : null,
        });
      }
      // Delivery aparece no histórico sem expor telefone e endereço.
      const deliveries=(await client.query<Record<string,unknown>>(
        `SELECT d.id,d.state,d.created_at AS "openedAt",d.paid_at AS "closedAt",
            d.total_cents AS "totalCents",d.paid_method AS method,b.name AS "branchName"
          FROM public.food_delivery_order d JOIN public.branch b
            ON b.tenant_id=d.tenant_id AND b.company_id=d.company_id AND b.id=d.branch_id
          WHERE d.tenant_id=$1 AND d.company_id=$2 AND d.state<>'cancelled'
          ORDER BY d.created_at DESC LIMIT $3`,
        [scope.tenantId,scope.companyId,limit])).rows;
      for(const row of deliveries) {
        const closed=row.closedAt!==null;
        orders.push({id:row.id,state:closed?'closed':row.state==='delivered'?'awaiting_bill':'open',
          openedAt:row.openedAt,closedAt:row.closedAt,partySize:null,
          tableName:'Entrega',area:'Delivery',branchName:row.branchName,
          itemCents:Number(row.totalCents),serviceFeePercent:closed?null:0,
          feeWaived:false,feeCents:0,totalCents:Number(row.totalCents),
          method:row.method&&methods.has(String(row.method))?String(row.method):null});
      }
      orders.sort((a,b) => Number(b.state !== 'closed')-Number(a.state !== 'closed')
        || new Date(b.openedAt as string).getTime()-new Date(a.openedAt as string).getTime());
      return { orders: orders.slice(0,limit) };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function foodFinance(req: CompanyRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const days = daysParam(req);
    if (days === null) return respond(res, 400, { code: 'INVALID_QUERY' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, null, 'report')) return null;
      const zone = await timezone(client, scope.tenantId, scope.companyId);
      const rows = (await client.query<Record<string, unknown>>(`SELECT p.id, p.created_at AS "createdAt", p.method, p.amount_cents::bigint AS "amountCents",
          p.fee_cents::bigint AS "feeCents", COALESCE(t.name,p.display_label,'Balcão') AS "tableName", b.name AS "branchName", u.name AS "receivedBy",
           CASE WHEN p.method='mixed' THEN (
             SELECT COALESCE(jsonb_agg(jsonb_build_object('method',a.method,'amountCents',a.amount_cents)
               ORDER BY a.ordinal),'[]'::jsonb)
             FROM public.food_payment_split a WHERE a.tenant_id=p.tenant_id AND a.company_id=p.company_id
               AND a.branch_id=p.branch_id AND a.payment_id=p.id
           ) ELSE NULL END AS parts
        FROM (
          SELECT p.tenant_id,p.company_id,p.branch_id,p.id,p.created_at,p.method,p.amount_cents,p.fee_cents,p.received_by,s.table_id,NULL::text AS display_label
          FROM public.food_payment p
          JOIN public.food_table_session s ON s.tenant_id=p.tenant_id AND s.company_id=p.company_id AND s.branch_id=p.branch_id AND s.id=p.session_id
          UNION ALL
          SELECT pos.tenant_id,pos.company_id,pos.branch_id,pos.id,pos.created_at,pos.method,pos.amount_cents,0::bigint AS fee_cents,
            pos.created_by AS received_by,NULL::uuid AS table_id,NULL::text AS display_label FROM public.food_pos_sale pos
          UNION ALL
          SELECT d.tenant_id,d.company_id,d.branch_id,d.id,d.paid_at,d.paid_method,d.total_cents,
            0::bigint AS fee_cents,d.paid_by,NULL::uuid AS table_id,'Entrega'::text AS display_label
          FROM public.food_delivery_order d WHERE d.paid_at IS NOT NULL
        ) p
        LEFT JOIN public.food_table t ON t.tenant_id=p.tenant_id AND t.company_id=p.company_id AND t.branch_id=p.branch_id AND t.id=p.table_id
        JOIN public.branch b ON b.tenant_id=p.tenant_id AND b.company_id=p.company_id AND b.id=p.branch_id
        JOIN public."user" u ON u.id=p.received_by
        WHERE p.tenant_id=$1 AND p.company_id=$2
          AND (p.created_at AT TIME ZONE $3)::date >= (clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1)
        ORDER BY p.created_at DESC LIMIT 500`, [scope.tenantId, scope.companyId, zone, days])).rows;
      const payments = rows.map(row => ({
        id: String(row.id), createdAt: row.createdAt, method: String(row.method), amountCents: Number(row.amountCents),
        feeCents: Number(row.feeCents), tableName: String(row.tableName), branchName: String(row.branchName), receivedBy: String(row.receivedBy),
         parts: Array.isArray(row.parts) ? row.parts : null,
      }));
      // A listagem é limitada aos últimos 500 registros para o UI; os totais e métodos
      // sempre consultam TODO o intervalo, nunca o recorte paginado.
      const aggregation = (await client.query<{
        method: string | null; revenueCents: string; feeCents: string; orders: string; isTotal: number;
      }>(`SELECT p.method, COALESCE(SUM(p.amount_cents), 0)::bigint AS "revenueCents",
          COALESCE(SUM(p.fee_cents), 0)::bigint AS "feeCents",
          COUNT(*)::bigint AS orders, GROUPING(p.method)::int AS "isTotal"
        FROM (
          SELECT tenant_id,company_id,created_at,method,amount_cents,fee_cents FROM public.food_payment
          UNION ALL
          SELECT tenant_id,company_id,created_at,method,amount_cents,0::bigint AS fee_cents FROM public.food_pos_sale
          UNION ALL
          SELECT tenant_id,company_id,paid_at,paid_method,total_cents,0::bigint
            FROM public.food_delivery_order WHERE paid_at IS NOT NULL
        ) p
        WHERE p.tenant_id=$1 AND p.company_id=$2
          AND (p.created_at AT TIME ZONE $3)::date >= (clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1)
        GROUP BY ROLLUP(p.method)`, [scope.tenantId, scope.companyId, zone, days])).rows;
      const grandTotal = aggregation.find(row => row.isTotal === 1);
      const revenueCents = Number(grandTotal?.revenueCents ?? 0);
      const orders = Number(grandTotal?.orders ?? 0);
      const totals = {
        revenueCents, feeCents: Number(grandTotal?.feeCents ?? 0),
        orders, ticketCents: orders ? Math.round(revenueCents / orders) : 0,
      };
      // Cada fechamento continua contando como um único pedido no total.
      // Para a participação por forma de pagamento, redistribuir o resumo
      // "mixed" pelas partes comprovadas, sem duplicar o faturamento.
      const methodTotals = new Map<string, {method: string; amountCents: number; orders: number}>();
      for (const row of aggregation) {
        if (row.isTotal !== 0 || row.method === null || row.method === 'mixed') continue;
        methodTotals.set(String(row.method), { method: String(row.method),
          amountCents: Number(row.revenueCents), orders: Number(row.orders) });
      }
      if (aggregation.some(row => row.isTotal === 0 && row.method === 'mixed')) {
        const splitRows = (await client.query<{method:string;amountCents:string;orders:string}>(
          `SELECT a.method,SUM(a.amount_cents)::bigint AS "amountCents",COUNT(*)::bigint AS orders
           FROM public.food_payment_split a JOIN public.food_payment p
             ON p.tenant_id=a.tenant_id AND p.company_id=a.company_id
             AND p.branch_id=a.branch_id AND p.id=a.payment_id
           WHERE p.tenant_id=$1 AND p.company_id=$2 AND p.method='mixed'
             AND (p.created_at AT TIME ZONE $3)::date >= (clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1)
           GROUP BY a.method`, [scope.tenantId, scope.companyId, zone, days])).rows;
        for (const part of splitRows) {
          const old = methodTotals.get(part.method) ?? { method: part.method, amountCents: 0, orders: 0 };
          methodTotals.set(part.method, { ...old, amountCents: old.amountCents + Number(part.amountCents),
            orders: old.orders + Number(part.orders) });
        }
      }
      const methods = [...methodTotals.values()].sort((a, b) => b.amountCents - a.amountCents);
      return { days, payments, totals, methods };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function foodReport(req: CompanyRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const days = daysParam(req, 7);
    if (days === null) return respond(res, 400, { code: 'INVALID_QUERY' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, null, 'report')) return null;
      const zone = await timezone(client, scope.tenantId, scope.companyId);
      const series = (await client.query(`SELECT to_char(d::date,'YYYY-MM-DD') AS date, COALESCE(SUM(p.amount_cents),0)::bigint AS "revenueCents", COUNT(p.id)::int AS orders
        FROM generate_series((clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1), (clock_timestamp() AT TIME ZONE $3)::date, interval '1 day') d
        LEFT JOIN (
          SELECT tenant_id,company_id,created_at,amount_cents,id FROM public.food_payment
          UNION ALL
          SELECT tenant_id,company_id,created_at,amount_cents,id FROM public.food_pos_sale
          UNION ALL
          SELECT tenant_id,company_id,paid_at,total_cents,id FROM public.food_delivery_order WHERE paid_at IS NOT NULL
        ) p ON p.tenant_id=$1 AND p.company_id=$2 AND (p.created_at AT TIME ZONE $3)::date = d::date
        GROUP BY d ORDER BY d`, [scope.tenantId, scope.companyId, zone, days])).rows as { date: string; revenueCents: string; orders: number }[];
      const byMethod = (await client.query(`SELECT p.method, SUM(p.amount_cents)::bigint AS "amountCents", COUNT(*)::int AS orders
        FROM (
          SELECT tenant_id,company_id,created_at,method,amount_cents
            FROM public.food_payment WHERE method<>'mixed'
          UNION ALL
          SELECT p.tenant_id,p.company_id,p.created_at,a.method,a.amount_cents
            FROM public.food_payment p JOIN public.food_payment_split a
              ON a.tenant_id=p.tenant_id AND a.company_id=p.company_id
              AND a.branch_id=p.branch_id AND a.payment_id=p.id
            WHERE p.method='mixed'
          UNION ALL
          SELECT tenant_id,company_id,created_at,method,amount_cents FROM public.food_pos_sale
          UNION ALL
          SELECT tenant_id,company_id,paid_at,paid_method,total_cents
            FROM public.food_delivery_order WHERE paid_at IS NOT NULL
        ) p WHERE p.tenant_id=$1 AND p.company_id=$2
          AND (p.created_at AT TIME ZONE $3)::date >= (clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1)
        GROUP BY p.method ORDER BY "amountCents" DESC`, [scope.tenantId, scope.companyId, zone, days])).rows as { method: string; amountCents: string; orders: number }[];
      const top = (await client.query(`SELECT i.name,SUM(i.quantity)::int AS quantity,SUM(i.unit_price_cents*i.quantity)::bigint AS "revenueCents"
        FROM (
          SELECT si.tenant_id,si.company_id,si.product_id,si.name,si.quantity,si.unit_price_cents,s.closed_at AS sold_at
          FROM public.food_session_item si
          JOIN public.food_table_session s ON s.tenant_id=si.tenant_id AND s.company_id=si.company_id AND s.branch_id=si.branch_id AND s.id=si.session_id
          WHERE si.state<>'cancelled' AND s.closed_at IS NOT NULL
          UNION ALL
          SELECT pi.tenant_id,pi.company_id,pi.product_id,pi.name,pi.quantity,pi.unit_price_cents,s.created_at AS sold_at
          FROM public.food_pos_item pi
          JOIN public.food_pos_sale s ON s.tenant_id=pi.tenant_id AND s.company_id=pi.company_id AND s.branch_id=pi.branch_id AND s.id=pi.sale_id
          UNION ALL
          SELECT di.tenant_id,di.company_id,di.product_id,di.name,di.quantity,di.unit_price_cents,
            d.paid_at AS sold_at FROM public.food_delivery_item di JOIN public.food_delivery_order d
              ON d.tenant_id=di.tenant_id AND d.company_id=di.company_id
              AND d.branch_id=di.branch_id AND d.id=di.order_id
          WHERE d.paid_at IS NOT NULL
        ) i
        WHERE i.tenant_id=$1 AND i.company_id=$2
          AND (i.sold_at AT TIME ZONE $3)::date >= (clock_timestamp() AT TIME ZONE $3)::date - ($4::int - 1)
        GROUP BY i.product_id,i.name ORDER BY quantity DESC,i.name LIMIT 8`, [scope.tenantId, scope.companyId, zone, days])).rows as { name: string; quantity: number; revenueCents: string }[];
      const totals = series.reduce((acc, day) => ({ revenueCents: acc.revenueCents + Number(day.revenueCents), orders: acc.orders + day.orders }), { revenueCents: 0, orders: 0 });
      return {
        days,
        series: series.map(day => ({ date: day.date, revenueCents: Number(day.revenueCents), orders: day.orders })),
        methods: byMethod.map(row => ({ method: row.method, amountCents: Number(row.amountCents), orders: row.orders })),
        topProducts: top.map(row => ({ name: row.name, quantity: row.quantity, revenueCents: Number(row.revenueCents) })),
        totals: { ...totals, ticketCents: totals.orders ? Math.round(totals.revenueCents / totals.orders) : 0 },
      };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
