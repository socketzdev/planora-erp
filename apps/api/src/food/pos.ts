import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource } from './access';
import { ids, readJson, onlyKeys, sqlError } from './session-shared';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
const methods = new Set(['cash','pix','card_credit','card_debit','meal_voucher']);
type Item = { productId: string; quantity: number };

export async function createPosSale(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res,403,{code:'FORBIDDEN_ORIGIN'}); }
  try {
    const identity = await userFor(req,res,service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res,401,{code:'UNAUTHENTICATED'}); }
    const scope = ids(req.params);
    if (!scope) { req.resume(); return respond(res,404,{code:'NOT_FOUND'}); }
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !uuid.test(key)) { req.resume(); return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'}); }
    const body = await readJson(req,res);
    if (!body) return;
    if (!onlyKeys(body,['items','method']) || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50
      || typeof body.method !== 'string' || !methods.has(body.method)) return respond(res,400,{code:'INVALID_SALE'});
    const items: Item[] = [], seen = new Set<string>();
    for (const entry of body.items) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return respond(res,400,{code:'INVALID_SALE'});
      const row = entry as Record<string,unknown>;
      if (!onlyKeys(row,['productId','quantity']) || Object.keys(row).length !== 2
        || typeof row.productId !== 'string' || !uuid.test(row.productId)
        || typeof row.quantity !== 'number' || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 99)
        return respond(res,400,{code:'INVALID_SALE'});
      const productId = row.productId.toLowerCase();
      if (seen.has(productId)) return respond(res,400,{code:'INVALID_SALE'});
      seen.add(productId);
      items.push({productId,quantity:row.quantity});
    }
    const data = await withContext(service.pool,identity,scope.tenantId,async client => {
      if (!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'pos')) return null;
      const row = (await client.query<{result: Record<string,unknown>}>(
        'SELECT public.food_pos_checkout($1,$2,$3,$4::jsonb,$5,$6) AS result',
        [scope.tenantId,scope.companyId,scope.branchId,JSON.stringify(items),body.method,key.toLowerCase()])).rows[0]?.result;
      if (!row) return null;
      if (row.error === 'forbidden') throw new TenantAccessError(403,'FORBIDDEN');
      if (row.error === 'product_not_found') throw new TenantAccessError(404,'PRODUCT_NOT_FOUND');
      if (row.error === 'idempotency_conflict') throw new TenantAccessError(409,'IDEMPOTENCY_CONFLICT');
      if (row.error) throw new TenantAccessError(400,'INVALID_SALE');
      return row;
    });
    return data ? respond(res,data.replayed===true?200:201,data) : respond(res,404,{code:'NOT_FOUND'});
  } catch (error) {
    const mapped = sqlError(error);
    if (mapped) return respond(res,mapped.status,{code:mapped.code});
    return fail(res,error);
  }
}

export async function listPosSales(req: Request, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req,res,service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res,401,{code:'UNAUTHENTICATED'});
    const scope = ids(req.params);
    if (!scope) return respond(res,404,{code:'NOT_FOUND'});
    const limitString = new URL(req.url ?? '/', 'http://localhost').searchParams.get('limit');
    if (limitString!==null && !/^(?:[1-9]|[1-4][0-9]|50)$/.test(limitString)) return respond(res,400,{code:'INVALID_QUERY'});
    const limit = limitString===null ? 20 : Number(limitString);
    const data = await withContext(service.pool,identity,scope.tenantId,async client => {
      if (!await checkFoodResource(client,scope.tenantId,scope.companyId,scope.branchId,'pos')) return null;
      const rows = (await client.query(`SELECT s.id,s.method,s.amount_cents::bigint AS "amountCents",s.created_at AS "createdAt",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('productId',i.product_id,'name',i.name,
          'unitPriceCents',i.unit_price_cents,'quantity',i.quantity) ORDER BY i.name)
          FROM public.food_pos_item i WHERE i.tenant_id=s.tenant_id AND i.company_id=s.company_id
            AND i.branch_id=s.branch_id AND i.sale_id=s.id),'[]'::jsonb) AS items
        FROM public.food_pos_sale s WHERE s.tenant_id=$1 AND s.company_id=$2 AND s.branch_id=$3
        ORDER BY s.created_at DESC,s.id DESC LIMIT $4`,
        [scope.tenantId,scope.companyId,scope.branchId,limit])).rows;
      const permission = await client.query('SELECT 1 FROM public.food_table_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5',
        [scope.tenantId,scope.companyId,scope.branchId,identity.userId,'manage']);
      return { sales: rows.map(row => ({ ...row, amountCents: Number(row.amountCents) })), canSell: permission.rowCount===1 };
    });
    return data ? respond(res,200,data) : respond(res,404,{code:'NOT_FOUND'});
  } catch(error) { return fail(res,error); }
}
