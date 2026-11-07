import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import type { createAuth } from '../auth/auth';
import { authorizePlatform } from '../auth/platform-mfa';
import { prepareAuthBody } from '../auth/request-security';
import { accessHandled, fail, respond, userFor, uuid, withContext } from '../auth/tenant-context';
import { createCompanyWriteProof } from './company-write-proof';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type OwnerRequest = IncomingMessage & { params: { id: string } };
type CompanyOwnerRequest = IncomingMessage & { params: { tenantId: string; companyId: string } };
const emailPattern = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function companyIds(params: { tenantId: string; companyId: string }): { tenantId: string; companyId: string } | null {
  const tenantId = params.tenantId.toLowerCase();
  const companyId = params.companyId.toLowerCase();
  return uuid.test(tenantId) && uuid.test(companyId) ? { tenantId, companyId } : null;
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

function onlyKeys(body: Record<string, unknown>, allowed: string[]): boolean {
  const keys = Object.keys(body);
  return keys.length <= allowed.length && keys.every(key => allowed.includes(key));
}

async function operatorGate(req: IncomingMessage, res: ServerResponse, service: Service, trustedOrigin: string) {
  if (req.headers.origin !== trustedOrigin) { req.resume(); respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); return null; }
  const access = await authorizePlatform(req, res, service, 'platform.companies.owner');
  if (!access) { req.resume(); return null; }
  if (req.headers['x-planora-actor'] !== access.session.user.id) { req.resume(); respond(res, 403, { code: 'ACTOR_CHANGED' }); return null; }
  const idempotencyKey = req.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || !uuid.test(idempotencyKey)) { req.resume(); respond(res, 400, { code: 'INVALID_IDEMPOTENCY_KEY' }); return null; }
  const body = await readJson(req, res);
  if (!body) return null;
  return { access, idempotencyKey: idempotencyKey.toLowerCase(), body };
}

function writeProof(access: NonNullable<Awaited<ReturnType<typeof authorizePlatform>>>, payload: string, key: string, action: 'owner.link' | 'owner.revoke') {
  const keyId = process.env.PLATFORM_WRITE_KEY_ID;
  if (!keyId || !uuid.test(keyId)) return null;
  return createCompanyWriteProof({ actor: access.session.user.id, session: access.session.session.id, grantId: access.grantId,
    mfaGeneration: access.mfaGeneration, roleState: access.roleState }, payload, key, keyId.toLowerCase(), process.env.PLATFORM_WRITE_SECRET, action);
}

export async function createOwnerLink(req: CompanyOwnerRequest, res: ServerResponse, service: Service, controlPool: Pool | null, trustedOrigin: string): Promise<void> {
  const gate = await operatorGate(req, res, service, trustedOrigin);
  if (!gate) return;
  const { access, idempotencyKey, body } = gate;
  const ids = companyIds(req.params);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!ids || !onlyKeys(body, ['email']) || !emailPattern.test(email) || email.length > 254) {
    return respond(res, 400, { code: 'INVALID_OWNER' });
  }
  const payload = JSON.stringify({ tenantId: ids.tenantId, companyId: ids.companyId, email });
  if (!controlPool) return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  const proof = writeProof(access, payload, idempotencyKey, 'owner.link');
  if (!proof) return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  try {
    const result = await controlPool.query<{ result: Record<string, unknown> | null }>('SELECT public.platform_owner_link_create($1,$2,$3) AS result', [proof.assertion, proof.signature, payload]);
    const row = result.rows[0]?.result;
    if (!row || typeof row !== 'object') throw new Error('empty result');
    if (row.error === 'user_not_found') return respond(res, 404, { code: 'USER_NOT_FOUND' });
    if (row.error === 'not_found') return respond(res, 404, { code: 'COMPANY_NOT_FOUND' });
    if (row.error === 'active_exists') return respond(res, 409, { code: 'OWNER_LINK_EXISTS' });
    if (row.error === 'conflict') return respond(res, 409, { code: 'OWNER_LINK_NOT_PENDING' });
    if (row.error) throw new Error('invalid result');
    return respond(res, row.replayed === true ? 200 : 201, { state: 'pending', replayed: row.replayed === true });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === '22023') return respond(res, 400, { code: 'INVALID_OWNER' });
    if (code === '42501') return respond(res, 403, { code: 'FORBIDDEN' });
    return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  }
}

export async function revokeOwnerLink(req: CompanyOwnerRequest, res: ServerResponse, service: Service, controlPool: Pool | null, trustedOrigin: string): Promise<void> {
  const gate = await operatorGate(req, res, service, trustedOrigin);
  if (!gate) return;
  const { access, idempotencyKey, body } = gate;
  const ids = companyIds(req.params);
  if (!ids || !onlyKeys(body, [])) {
    return respond(res, 400, { code: 'INVALID_COMPANY' });
  }
  const payload = JSON.stringify(ids);
  if (!controlPool) return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  const proof = writeProof(access, payload, idempotencyKey, 'owner.revoke');
  if (!proof) return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  try {
    const result = await controlPool.query<{ result: Record<string, unknown> | null }>('SELECT public.platform_owner_link_revoke($1,$2,$3) AS result', [proof.assertion, proof.signature, payload]);
    const row = result.rows[0]?.result;
    if (!row || typeof row !== 'object') throw new Error('empty result');
    if (row.error === 'not_found') return respond(res, 404, { code: 'NO_ACTIVE_LINK' });
    if (row.error === 'conflict') return respond(res, 409, { code: 'OWNER_LINK_CONFLICT' });
    if (row.error) throw new Error('invalid result');
    return respond(res, 200, { state: 'revoked', replayed: row.replayed === true });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === '22023') return respond(res, 400, { code: 'INVALID_COMPANY' });
    if (code === '42501') return respond(res, 403, { code: 'FORBIDDEN' });
    return respond(res, 503, { code: 'WRITE_UNAVAILABLE' });
  }
}

export async function listMyOwnerLinks(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const links = await withContext(service.pool, identity, '', async client => {
      const result = await client.query<{ links: unknown }>('SELECT public.platform_owner_mine($1) AS links', [identity.userId]);
      return result.rows[0]?.links ?? [];
    });
    return respond(res, 200, { links });
  } catch (error) { return fail(res, error); }
}

async function resolveLink(req: OwnerRequest, res: ServerResponse, service: Service, trustedOrigin: string, action: 'accept' | 'refuse'): Promise<void> {
  if (req.headers.origin !== trustedOrigin) { req.resume(); return respond(res, 403, { code: 'FORBIDDEN_ORIGIN' }); }
  const linkId = req.params.id.toLowerCase();
  if (!uuid.test(linkId)) return respond(res, 404, { code: 'NOT_FOUND' });
  try {
    const identity = await userFor(req, res, service);
    if (identity === accessHandled) return;
    if (!identity) return respond(res, 401, { code: 'UNAUTHENTICATED' });
    const outcome = await withContext(service.pool, identity, '', async client => {
      const result = await client.query<{ result: string }>(`SELECT public.platform_owner_link_${action}($1,$2) AS result`, [linkId, identity.userId]);
      return result.rows[0]?.result ?? 'unavailable';
    });
    if (outcome === 'accepted' || outcome === 'refused') return respond(res, 200, { state: outcome });
    if (outcome === 'not_found') return respond(res, 404, { code: 'NOT_FOUND' });
    if (outcome === 'expired') return respond(res, 409, { code: 'OWNER_LINK_EXPIRED' });
    if (outcome === 'membership_suspended') return respond(res, 409, { code: 'MEMBERSHIP_SUSPENDED' });
    if (outcome === 'conflict') return respond(res, 409, { code: 'OWNER_LINK_CONFLICT' });
    return respond(res, 503, { code: 'UNAVAILABLE' });
  } catch (error) { return fail(res, error); }
}

export async function acceptOwnerLink(req: OwnerRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return resolveLink(req, res, service, trustedOrigin, 'accept');
}

export async function refuseOwnerLink(req: OwnerRequest, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  return resolveLink(req, res, service, trustedOrigin, 'refuse');
}
