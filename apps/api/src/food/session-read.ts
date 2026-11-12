import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';
import type { Service, TableRequest } from './session-shared';
import { ids } from './session-shared';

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
          s.customer_id AS "customerId", (SELECT c.name FROM public.food_customer c
            WHERE c.tenant_id=s.tenant_id AND c.company_id=s.company_id AND c.branch_id=s.branch_id AND c.id=s.customer_id) AS "customerName",
          COALESCE((SELECT SUM(i.unit_price_cents * i.quantity) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "itemCents",
          COALESCE(s.bill_fee_percent, (SELECT c.service_fee_percent FROM public.food_branch_config c WHERE c.tenant_id=s.tenant_id AND c.company_id=s.company_id AND c.branch_id=s.branch_id), 0)::int AS "serviceFeePercent",
          COALESCE((SELECT COUNT(*) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "itemCount",
          COALESCE((SELECT SUM(i.quantity) FROM public.food_session_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id AND i.branch_id=s.branch_id AND i.session_id=s.id AND i.state<>'cancelled'), 0) AS "quantity"
        FROM public.food_table_session s JOIN public."user" u ON u.id = s.opened_by
        WHERE s.tenant_id=$1 AND s.company_id=$2 AND s.branch_id=$3 AND s.table_id=$4 AND s.state <> 'closed'`, [scope.tenantId, scope.companyId, scope.branchId, tableId]);
      const session = sessionResult.rows[0] as undefined | { id: string; state: string; openedAt: Date; partySize: number | null; notes: string; feeWaived: boolean; openedBy: string; customerId: string | null; customerName: string | null; itemCents: string | number; serviceFeePercent: string | number; itemCount: string | number; quantity: string | number };
      if (!session) return { tableId, session: null };
      // Meio centavo para cima; mesma regra das migrações 0053/0054 (não alterar em só um lado).
      const itemCents = Number(session.itemCents);
      const serviceFeePercent = Number(session.serviceFeePercent);
      const feeCents = session.feeWaived ? 0 : Math.floor((itemCents * serviceFeePercent + 50) / 100);
      const items = (await client.query(`SELECT i.id, i.product_id AS "productId", i.name, i.unit_price_cents AS "unitPriceCents", i.quantity, i.notes, i.state, i.added_at AS "addedAt", p.category
        FROM public.food_session_item i JOIN public.food_product p ON p.tenant_id=i.tenant_id AND p.company_id=i.company_id AND p.branch_id=i.branch_id AND p.id=i.product_id
        WHERE i.tenant_id=$1 AND i.company_id=$2 AND i.branch_id=$3 AND i.session_id=$4
        ORDER BY i.added_at, i.id`, [scope.tenantId, scope.companyId, scope.branchId, session.id])).rows;
      // A tela de mesa atualiza frequentemente. Nunca retornar um histórico
      // ilimitado por consulta: buscar os 201 últimos e mostrar até 200.
      // A ordenação cronológica antiga é preservada para a interface.
      const recentEvents = (await client.query(`SELECT e.at, u.name AS actor, e.event, e.details FROM public.food_session_event e JOIN public."user" u ON u.id = e.actor
        WHERE e.tenant_id=$1 AND e.company_id=$2 AND e.branch_id=$3 AND e.session_id=$4 ORDER BY e.at DESC, e.id DESC LIMIT 201`,
        [scope.tenantId, scope.companyId, scope.branchId, session.id])).rows;
      const eventsTruncated=recentEvents.length>200;
      const events=recentEvents.slice(0,200).reverse();
      return { tableId, session: { ...session,
        itemCents, serviceFeePercent, feeCents, totalCents: itemCents + feeCents, itemCount: Number(session.itemCount), quantity: Number(session.quantity), items, events, eventsTruncated } };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
