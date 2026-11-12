import type { IncomingMessage, ServerResponse } from 'node:http';
import type { createAuth } from '../auth/auth';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, TenantAccessError, userFor, uuid, withContext } from '../auth/tenant-context';
import { checkFoodResource, isFoodWaiter } from './access';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Request = IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string } };
type Product = { id: string; name: string; description: string; category: string; priceCents: number };
type ProductInput = Omit<Product, 'id'>;
const categories = new Set(['Pizzas', 'Lanches', 'Porções', 'Bebidas', 'Sobremesas', 'Outros']);
const pageSize = 100;

function validate(input: unknown): ProductInput | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !['name', 'description', 'category', 'priceCents'].includes(key))) return null;
  if (typeof value.name !== 'string' || typeof value.description !== 'string' || typeof value.category !== 'string' || typeof value.priceCents !== 'number') return null;
  const name = value.name.trim(), description = value.description.trim();
  if (!name || name.length > 100 || description.length > 120 || /[\u0000-\u001f\u007f]/.test(name + description) || !categories.has(value.category)) return null;
  if (!Number.isSafeInteger(value.priceCents) || value.priceCents < 1 || value.priceCents > 10000000) return null;
  return { name, description, category: value.category, priceCents: value.priceCents };
}

export async function listFoodProducts(req: Request, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase(), branchId = req.params.branchId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId) || !uuid.test(branchId)) return respond(res, 404, { code: 'NOT_FOUND' });
    const cursor = new URL(req.url ?? '/', 'http://localhost').searchParams.get('cursor');
    if (cursor !== null && !uuid.test(cursor)) return respond(res, 400, { code: 'INVALID_CURSOR' });
    const data = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkFoodResource(client, tenantId, companyId, branchId, 'product')) return null;
      const rows = (await client.query<Product>('SELECT id,name,description,category,price_cents AS "priceCents" FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND ($4::uuid IS NULL OR id>$4::uuid) ORDER BY id LIMIT $5', [tenantId, companyId, branchId, cursor, pageSize + 1])).rows;
      const canManage = (await client.query('SELECT 1 FROM public.food_product_permission WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND user_id=$4 AND permission=$5', [tenantId, companyId, branchId, identity.userId, 'manage'])).rowCount === 1;
      const products = rows.slice(0, pageSize);
      return { products, canManage, nextCursor: rows.length > pageSize ? products[products.length - 1].id : null };
    });
    return data ? respond(res, 200, data) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) { return fail(res, error); }
}

export async function createFoodProduct(req: Request, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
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
    try { input = JSON.parse((req as Request & { body: string }).body) as unknown; } catch { return respond(res, 400, { code: 'INVALID_JSON' }); }
    const product = validate(input);
    if (!product) return respond(res, 400, { code: 'INVALID_PRODUCT' });
    const result = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkFoodResource(client, tenantId, companyId, branchId, 'product')) return null;
      if(await isFoodWaiter(client,tenantId,companyId)) throw new TenantAccessError(403,'FORBIDDEN');
      const permission = await client.query<{ allowed: boolean }>('SELECT public.food_lock_product_manage($1,$2,$3) AS allowed', [tenantId, companyId, branchId]);
      if (!permission.rows[0]?.allowed) throw new TenantAccessError(403, 'FORBIDDEN');
      const inserted = await client.query<Product>(`INSERT INTO public.food_product (tenant_id,company_id,branch_id,name,description,category,price_cents,created_by,request_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT ON CONSTRAINT food_product_request_unique DO NOTHING RETURNING id,name,description,category,price_cents AS "priceCents"`, [tenantId, companyId, branchId, product.name, product.description, product.category, product.priceCents, identity.userId, key.toLowerCase()]);
      if (inserted.rows[0]) return { product: inserted.rows[0], replayed: false };
      const original = (await client.query<Product>('SELECT id,name,description,category,price_cents AS "priceCents" FROM public.food_product WHERE tenant_id=$1 AND company_id=$2 AND branch_id=$3 AND created_by=$4 AND request_key=$5', [tenantId, companyId, branchId, identity.userId, key.toLowerCase()])).rows[0];
      if (!original || original.name !== product.name || original.description !== product.description || original.category !== product.category || original.priceCents !== product.priceCents) throw new TenantAccessError(409, 'IDEMPOTENCY_CONFLICT');
      return { product: original, replayed: true };
    });
    return result ? respond(res, result.replayed ? 200 : 201, result) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return respond(res, 409, { code: 'PRODUCT_CONFLICT' });
    return fail(res, error);
  }
}

export async function updateFoodProduct(req: IncomingMessage & { params: { tenantId: string; companyId: string; branchId: string; productId: string } }, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) { req.resume(); return; }
    if (!identity) { req.resume(); return respond(res, 401, { code: 'UNAUTHENTICATED' }); }
    const tenantId = req.params.tenantId.toLowerCase(), companyId = req.params.companyId.toLowerCase(), branchId = req.params.branchId.toLowerCase(), productId = req.params.productId.toLowerCase();
    if (!uuid.test(tenantId) || !uuid.test(companyId) || !uuid.test(branchId) || !uuid.test(productId)) { req.resume(); return respond(res, 404, { code: 'NOT_FOUND' }); }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res, 415, { code: 'INVALID_CONTENT_TYPE' }); }
    if (!await prepareAuthBody(req, res)) return;
    let input: unknown;
    try { input = JSON.parse((req as unknown as { body: string }).body) as unknown; } catch { return respond(res, 400, { code: 'INVALID_JSON' }); }
    const product = validate(input);
    if (!product) return respond(res, 400, { code: 'INVALID_PRODUCT' });
    const result = await withContext(service.pool, identity, tenantId, async client => {
      if (!await checkFoodResource(client, tenantId, companyId, branchId, 'product')) return null;
      if(await isFoodWaiter(client,tenantId,companyId)) throw new TenantAccessError(403,'FORBIDDEN');
      const written = await client.query<{ result: Record<string, unknown> }>('SELECT public.food_update_product($1,$2,$3,$4,$5,$6,$7,$8) AS result', [tenantId, companyId, branchId, productId, product.name, product.description, product.category, product.priceCents]);
      const row = written.rows[0]?.result;
      if (!row) return null;
      if (row.error === 'forbidden') throw new TenantAccessError(403, 'FORBIDDEN');
      if (row.error === 'not_found') return null;
      return { id: String(row.id), name: String(row.name), description: String(row.description), category: String(row.category), priceCents: Number(row.priceCents) };
    });
    return result ? respond(res, 200, { product: result }) : respond(res, 404, { code: 'NOT_FOUND' });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return respond(res, 409, { code: 'PRODUCT_CONFLICT' });
    return fail(res, error);
  }
}
