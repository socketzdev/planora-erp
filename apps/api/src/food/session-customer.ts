import type { ServerResponse } from 'node:http';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, requireFoodManager } from './access';
import type { Service, TableRequest } from './session-shared';
import { ids,readJson,onlyKeys,sqlError } from './session-shared';

export async function linkSessionCustomer(req: TableRequest,res: ServerResponse,service: Service,trustedOrigin: string): Promise<void> {
  if (req.headers.origin!==trustedOrigin) {req.resume();return respond(res,403,{code:'FORBIDDEN_ORIGIN'});}
  try {
    const identity=await userFor(req,res,service);
    if (identity===accessHandled) {req.resume();return;}
    if (!identity) {req.resume();return respond(res,401,{code:'UNAUTHENTICATED'});}
    const scope=ids(req.params),tableId=req.params.tableId.toLowerCase();
    if (!scope || !uuid.test(tableId)) {req.resume();return respond(res,404,{code:'NOT_FOUND'});}
    const body=await readJson(req,res);
    if (!body) return;
    if (!onlyKeys(body,['customerId']) || !Object.hasOwn(body,'customerId')
      || !(body.customerId===null || (typeof body.customerId==='string' && uuid.test(body.customerId))))
      return respond(res,400,{code:'INVALID_CUSTOMER'});
    const customerId=typeof body.customerId==='string' ? body.customerId.toLowerCase() : null;
    const result=await withContext(service.pool,identity,scope.tenantId,async client=>{
      if (!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'session')) return null;
      await requireFoodManager(client,scope.tenantId,scope.companyId,scope.branchId);
      const current=(await client.query<{id:string}>(`SELECT id FROM public.food_table_session
        WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND table_id=$4 AND state<>'closed'`,
        [scope.tenantId,scope.companyId,scope.branchId,tableId])).rows[0];
      if (!current) return {error:'not_found'};
      const row=(await client.query<{result:Record<string,unknown>}>(
        'SELECT public.food_link_session_customer($1,$2,$3,$4,$5,$6) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,tableId,current.id,customerId])).rows[0]?.result;
      if (!row) return null;
      if (row.error==='forbidden') throw new TenantAccessError(403,'FORBIDDEN');
      if (row.error==='customer_not_found') throw new TenantAccessError(404,'CUSTOMER_NOT_FOUND');
      if (row.error==='not_found') throw new TenantAccessError(404,'NOT_FOUND');
      if (row.error==='session_closed') throw new TenantAccessError(409,'SESSION_CLOSED');
      if (row.error) throw new TenantAccessError(400,'INVALID_CUSTOMER');
      return row;
    });
    return result ? respond(res,200,result) : respond(res,404,{code:'NOT_FOUND'});
  } catch(error) {
    const mapped=sqlError(error);
    if (mapped) return respond(res,mapped.status,{code:mapped.code});
    return fail(res,error);
  }
}
