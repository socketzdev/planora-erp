import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { validateCompany } from './company-validation';
import { createCompanyWriteProof } from './company-write-proof';

type Service = NonNullable<ReturnType<typeof createAuth>>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function respond(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type':'application/json', 'cache-control':'no-store', 'x-content-type-options':'nosniff' });
  res.end(JSON.stringify(body));
}

export async function createCompany(req: IncomingMessage, res: ServerResponse, service: Service, controlPool: Pool | null, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, {code:'FORBIDDEN_ORIGIN'}); }
  const access = await authorizePlatform(req, res, service, 'platform.companies.create');
  if (!access) { req.resume(); return; }
  if (req.headers['x-planora-actor'] !== access.session.user.id) { req.resume(); return respond(res, 403, {code:'ACTOR_CHANGED'}); }
  const idempotencyKey = req.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !uuid.test(idempotencyKey)) { req.resume(); return respond(res, 400, {code:'INVALID_IDEMPOTENCY_KEY'}); }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res, 415, {code:'INVALID_CONTENT_TYPE'}); }
  if (!await prepareAuthBody(req, res)) return;
  let input: unknown;
  try { input = JSON.parse((req as IncomingMessage & {body: string}).body) as unknown; }
  catch { return respond(res, 400, {code:'INVALID_JSON'}); }
  const checked = validateCompany(input);
  if (!checked.ok) return respond(res, 400, {code:'INVALID_COMPANY', issues:checked.issues});
  const keyId = process.env.PLATFORM_WRITE_KEY_ID;
  if (!controlPool || !keyId || !uuid.test(keyId)) return respond(res, 503, {code:'WRITE_UNAVAILABLE'});
  const payload = JSON.stringify(checked.value);
  const proof = createCompanyWriteProof({ actor:access.session.user.id, session:access.session.session.id, grantId:access.grantId,
    mfaGeneration:access.mfaGeneration, roleState:access.roleState }, payload, idempotencyKey.toLowerCase(), keyId.toLowerCase(), process.env.PLATFORM_WRITE_SECRET);
  if (!proof) return respond(res, 503, {code:'WRITE_UNAVAILABLE'});
  try {
    const result = await controlPool.query<{tenant_id: string | null; company_id: string | null; replayed: boolean; error_code: string | null}>(
      'SELECT * FROM public.platform_company_create($1,$2,$3)', [proof.assertion, proof.signature, payload]);
    const row = result.rows[0];
    if (!row) throw new Error('empty result');
    if (row.error_code === 'COMPANY_CONFLICT') return respond(res, 409, {code:'COMPANY_CONFLICT'});
    if (row.error_code === 'INVALID_SEGMENT' || row.error_code === 'INVALID_COMPANY') return respond(res, 400, {code:row.error_code});
    if (row.error_code || !row.tenant_id || !row.company_id) throw new Error('invalid result');
    return respond(res, row.replayed ? 200 : 201, {tenantId:row.tenant_id, companyId:row.company_id, status:'pending', replayed:row.replayed});
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
    if (code === '23505') return respond(res, 409, {code:'COMPANY_CONFLICT'});
    if (code === '23503') return respond(res, 400, {code:'INVALID_SEGMENT'});
    if (code === '42501') return respond(res, 403, {code:'FORBIDDEN'});
    return respond(res, 503, {code:'WRITE_UNAVAILABLE'});
  }
}
