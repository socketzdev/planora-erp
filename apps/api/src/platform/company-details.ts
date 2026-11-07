import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { createCompanyWriteProof } from './company-write-proof';
import { validateCompany } from './company-validation';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type CompanyRequest = IncomingMessage & {params: {tenantId: string; companyId: string}};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function respond(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, {'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify(body));
}
function config(): {keyId: string; secret: string} | null {
  const keyId = process.env.PLATFORM_WRITE_KEY_ID; const secret = process.env.PLATFORM_WRITE_SECRET;
  return keyId && secret && uuid.test(keyId) ? {keyId:keyId.toLowerCase(),secret} : null;
}
function ids(req: CompanyRequest): {tenantId: string; companyId: string} | null {
  const {tenantId,companyId} = req.params;
  return uuid.test(tenantId) && uuid.test(companyId) ? {tenantId:tenantId.toLowerCase(),companyId:companyId.toLowerCase()} : null;
}
function errorCode(error: unknown): unknown { return error && typeof error === 'object' && 'code' in error ? error.code : ''; }

export async function companyDetails(req: CompanyRequest, res: ServerResponse, service: Service, controlPool: Pool | null): Promise<void> {
  const access = await authorizePlatform(req, res, service, 'platform.companies.details.read');
  if (!access) return;
  const target = ids(req); if (!target) return respond(res, 404, {code:'NOT_FOUND'});
  const settings = config(); if (!controlPool || !settings) return respond(res, 503, {code:'UNAVAILABLE'});
  const payload = JSON.stringify(target);
  const proof = createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,grantId:access.grantId,
    mfaGeneration:access.mfaGeneration,roleState:access.roleState},payload,randomUUID(),settings.keyId,settings.secret,'company.details');
  if (!proof) return respond(res, 503, {code:'UNAVAILABLE'});
  try {
    const result = await controlPool.query<{company: object | null}>('SELECT public.platform_company_details($1,$2,$3) AS company',[proof.assertion,proof.signature,payload]);
    if (!result.rows[0]?.company) return respond(res, 404, {code:'NOT_FOUND'});
    return respond(res, 200, {company:result.rows[0].company});
  } catch (error) { return respond(res, errorCode(error)==='42501' ? 403 : 503, {code:errorCode(error)==='42501' ? 'FORBIDDEN' : 'UNAVAILABLE'}); }
}

export async function updateCompany(req: CompanyRequest, res: ServerResponse, service: Service, controlPool: Pool | null, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, {code:'FORBIDDEN_ORIGIN'}); }
  const access = await authorizePlatform(req, res, service, 'platform.companies.edit');
  if (!access) { req.resume(); return; }
  if (req.headers['x-planora-actor'] !== access.session.user.id) { req.resume(); return respond(res, 403, {code:'ACTOR_CHANGED'}); }
  const target = ids(req); if (!target) { req.resume(); return respond(res, 404, {code:'NOT_FOUND'}); }
  const idempotencyKey = req.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !uuid.test(idempotencyKey)) { req.resume(); return respond(res, 400, {code:'INVALID_IDEMPOTENCY_KEY'}); }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res, 415, {code:'INVALID_CONTENT_TYPE'}); }
  if (!await prepareAuthBody(req, res)) return;
  let input: unknown;
  try { input = JSON.parse((req as CompanyRequest & {body: string}).body) as unknown; } catch { return respond(res, 400, {code:'INVALID_JSON'}); }
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['version','data'].includes(key)) || !('version' in input) || !('data' in input) ||
      typeof input.version !== 'number' || !Number.isInteger(input.version) || input.version < 0 || input.version > 999999999) return respond(res, 400, {code:'INVALID_COMPANY'});
  const checked = validateCompany(input.data);
  if (!checked.ok) return respond(res, 400, {code:'INVALID_COMPANY',issues:checked.issues});
  const settings = config(); if (!controlPool || !settings) return respond(res, 503, {code:'WRITE_UNAVAILABLE'});
  const payload = JSON.stringify({...target,version:input.version,data:checked.value});
  const proof = createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,grantId:access.grantId,
    mfaGeneration:access.mfaGeneration,roleState:access.roleState},payload,idempotencyKey.toLowerCase(),settings.keyId,settings.secret,'company.update');
  if (!proof) return respond(res, 503, {code:'WRITE_UNAVAILABLE'});
  try {
    const result = await controlPool.query<{tenant_id:string | null;company_id:string | null;version:number | null;replayed:boolean;error_code:string | null}>('SELECT * FROM public.platform_company_update($1,$2,$3)',[proof.assertion,proof.signature,payload]);
    const row=result.rows[0]; if (!row) throw new Error('empty result');
    if (row.error_code==='NOT_FOUND') return respond(res,404,{code:'NOT_FOUND'});
    if (row.error_code==='VERSION_CONFLICT' || row.error_code==='COMPANY_CONFLICT') return respond(res,409,{code:row.error_code});
    if (row.error_code==='INVALID_SEGMENT' || row.error_code==='INVALID_COMPANY') return respond(res,400,{code:row.error_code});
    if (row.error_code || !row.tenant_id || !row.company_id || row.version===null) throw new Error('invalid result');
    return respond(res,200,{tenantId:row.tenant_id,companyId:row.company_id,version:row.version,replayed:row.replayed});
  } catch (error) {
    const code=errorCode(error);
    if (code==='P0002') return respond(res,404,{code:'NOT_FOUND'});
    if (code==='40001') return respond(res,409,{code:'VERSION_CONFLICT'});
    if (code==='23505') return respond(res,409,{code:'COMPANY_CONFLICT'});
    if (code==='23503') return respond(res,400,{code:'INVALID_SEGMENT'});
    if (code==='42501') return respond(res,403,{code:'FORBIDDEN'});
    return respond(res,503,{code:'WRITE_UNAVAILABLE'});
  }
}

export async function retryProvision(req: CompanyRequest, res: ServerResponse, service: Service, controlPool: Pool | null, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res,403,{code:'FORBIDDEN_ORIGIN'}); }
  const access=await authorizePlatform(req,res,service,'platform.companies.edit');
  if (!access) { req.resume(); return; }
  if (req.headers['x-planora-actor'] !== access.session.user.id) { req.resume(); return respond(res,403,{code:'ACTOR_CHANGED'}); }
  const target=ids(req); if (!target) { req.resume(); return respond(res,404,{code:'NOT_FOUND'}); }
  const idempotencyKey=req.headers['idempotency-key'];
  if (typeof idempotencyKey!=='string' || !uuid.test(idempotencyKey)) { req.resume(); return respond(res,400,{code:'INVALID_IDEMPOTENCY_KEY'}); }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) { req.resume(); return respond(res,415,{code:'INVALID_CONTENT_TYPE'}); }
  if (!await prepareAuthBody(req,res)) return;
  let body:unknown;
  try { body=JSON.parse((req as CompanyRequest & {body:string}).body) as unknown; } catch { return respond(res,400,{code:'INVALID_JSON'}); }
  if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==0) return respond(res,400,{code:'INVALID_REQUEST'});
  const settings=config(); if (!controlPool || !settings) return respond(res,503,{code:'UNAVAILABLE'});
  const payload=JSON.stringify(target);
  const proof=createCompanyWriteProof({actor:access.session.user.id,session:access.session.session.id,grantId:access.grantId,mfaGeneration:access.mfaGeneration,roleState:access.roleState},payload,idempotencyKey.toLowerCase(),settings.keyId,settings.secret,'company.provision.retry');
  if (!proof) return respond(res,503,{code:'UNAVAILABLE'});
  try {
    const result=await controlPool.query<{state:string}>('SELECT public.platform_provision_retry($1,$2,$3) AS state',[proof.assertion,proof.signature,payload]);
    const state=result.rows[0]?.state;
    if (state==='accepted') return respond(res,200,{result:'accepted'});
    if (state==='not_found') return respond(res,404,{code:'NOT_FOUND'});
    if (state==='invalid') return respond(res,400,{code:'INVALID_REQUEST'});
    if (state==='conflict') return respond(res,409,{code:'STATE_CONFLICT'});
    return respond(res,503,{code:'UNAVAILABLE'});
  } catch (error) { return respond(res,errorCode(error)==='42501' ? 403 : 503,{code:errorCode(error)==='42501' ? 'FORBIDDEN' : 'UNAVAILABLE'}); }
}
