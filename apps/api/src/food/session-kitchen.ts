import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, userFor, withContext } from '../auth/tenant-context';
import { checkFoodResource, requireFoodManager } from './access';
import type { Service, SessionRequest } from './session-shared';
import { ids } from './session-shared';

export async function listKitchen(req: SessionRequest, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const scope = ids(req.params);
    if (!scope) return respond(res, 404, { code: 'NOT_FOUND' });
    const data = await withContext(service.pool, identity, scope.tenantId, async client => {
      if (!await checkFoodResource(client, scope.tenantId, scope.companyId, scope.branchId, 'session')) return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const items = (await client.query(`SELECT i.id, i.name, i.quantity, i.notes, i.state, i.sent_at AS "sentAt",
          t.id AS "tableId", t.name AS "tableName", t.area AS "tableArea", s.id AS "sessionId"
        FROM public.food_session_item i
        JOIN public.food_table_session s ON s.tenant_id=i.tenant_id AND s.company_id=i.company_id AND s.branch_id=i.branch_id AND s.id=i.session_id
        JOIN public.food_table t ON t.tenant_id=s.tenant_id AND t.company_id=s.company_id AND t.branch_id=s.branch_id AND t.id=s.table_id
        WHERE i.tenant_id=$1 AND i.company_id=$2 AND i.branch_id=$3 AND i.state IN ('sent','preparing','ready')
        ORDER BY CASE i.state WHEN 'sent' THEN 0 WHEN 'preparing' THEN 1 ELSE 2 END, i.sent_at NULLS LAST, t.name, i.id`, [scope.tenantId, scope.companyId, scope.branchId])).rows;
      return { items };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}
