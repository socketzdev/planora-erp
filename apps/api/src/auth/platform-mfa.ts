import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fromNodeHeaders } from 'better-auth/node';
import { APIError } from 'better-auth/api';
import { authOriginPolicy, type createAuth } from './auth';
import {prepareAuthBody} from './request-security';
import {createOptionalMfaProof,readOptionalMfaProof,optionalMfaEligible,limitedPlatformPermissions,optionalMfaCookieName} from './optional-mfa';

type Service = NonNullable<ReturnType<typeof createAuth>>;
type Session = { session: { id: string }; user: { id: string } };
type Factor = { enabled: boolean; secret: string | null; verified: boolean | null; grant_id: string; mfa_generation: string; role_state: string; permissions: string[] };
const cookieName = 'planora_platform_mfa_v2';
const legacyCookieName = 'planora_platform_mfa';
const proofLifetimeMs = 15 * 60 * 1000;
const criticalActionFreshnessMs = 2 * 60 * 1000;
// Validade do segundo fator: checar somente após authorizePlatform verificar
// o cookie HMAC atrelado a ator, sessão, segredo TOTP e estado de permissões.
export function recentPlatformMfa(expiresAt: number, now = Date.now()): boolean {
  return Number.isSafeInteger(expiresAt) && Number.isSafeInteger(now)
    && expiresAt <= now + proofLifetimeMs
    && expiresAt >= now + proofLifetimeMs - criticalActionFreshnessMs;
}


function respond(res: ServerResponse, status: number, code: string): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify({ code }));
}
function signingSecret(): string | null {
  const secret = process.env.PLATFORM_MFA_SECRET;
  return secret && Buffer.byteLength(secret, 'utf8') >= 32 && secret !== process.env.BETTER_AUTH_SECRET ? secret : null;
}
async function sessionFor(req: IncomingMessage, res: ServerResponse, service: Service): Promise<Session | null> {
  if (!req.headers.cookie) return null;
  const result = await service.auth.api.getSession({ headers: fromNodeHeaders(req.headers), returnHeaders: true });
  const cookies = result.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  return result.response;
}
async function factorFor(service: Service, userId: string): Promise<Factor | null> {
  const result = await service.identityPool.query<Factor>(`SELECT u."twoFactorEnabled" AS enabled, f.secret, f.verified, a.grant_id, u.mfa_generation,
    ARRAY(SELECT DISTINCT rp.permission_code FROM public.platform_administrator_role ar
      JOIN public.platform_role r ON r.id = ar.role_id AND r.recovery_only = false
      JOIN public.platform_role_permission rp ON rp.role_id = r.id
      WHERE ar.user_id = u.id ORDER BY rp.permission_code) AS permissions,
    COALESCE((SELECT json_agg(json_build_array(r2.id, r2.policy_generation::text) ORDER BY r2.id)::text
      FROM public.platform_administrator_role ar2 JOIN public.platform_role r2 ON r2.id = ar2.role_id
      WHERE ar2.user_id = u.id), '[]') AS role_state
    FROM public.platform_administrator a JOIN public."user" u ON u.id = a.user_id
    LEFT JOIN public."twoFactor" f ON f."userId" = u.id
    WHERE a.user_id = $1 AND a.enabled = true`, [userId]);
  return result.rows[0] ?? null;
}
async function allowedAttempt(service: Service, userId: string): Promise<boolean> {
  const result = await service.pool.query<{ attempts: number }>(`INSERT INTO public.platform_mfa_attempt (user_id, attempts, window_start) VALUES ($1, 1, now())
    ON CONFLICT (user_id) DO UPDATE SET
      attempts = CASE WHEN platform_mfa_attempt.window_start < now() - interval '5 minutes' THEN 1 ELSE platform_mfa_attempt.attempts + 1 END,
      window_start = CASE WHEN platform_mfa_attempt.window_start < now() - interval '5 minutes' THEN now() ELSE platform_mfa_attempt.window_start END
    RETURNING attempts`, [userId]);
  return result.rows[0].attempts <= 8;
}
function signature(secret: string, expires: string, session: Session, factorSecret: string, grantId: string, generation: string, roleState: string): Buffer {
  const factorHash = createHash('sha256').update(factorSecret).digest('hex');
  return createHmac('sha256', secret).update(JSON.stringify(['planora-platform-v1', expires, session.user.id, session.session.id, factorHash, grantId, generation, roleState])).digest();
}
function proofExpiration(req: IncomingMessage, secret: string, session: Session, factorSecret: string, grantId: string, generation: string, roleState: string): number | null {
  const cookies = (req.headers.cookie ?? '').split(';').map(value => value.trim()).filter(value => value.startsWith(`${cookieName}=`));
  if (cookies.length !== 1) return null;
  const match = /^([0-9]{13})\.([A-Za-z0-9_-]{43})$/.exec(cookies[0].slice(cookieName.length + 1));
  if (!match) return null;
  const expires = Number(match[1]);
  if (expires <= Date.now() || expires > Date.now() + proofLifetimeMs) return null;
  const provided = Buffer.from(match[2], 'base64url');
  const expected = signature(secret, match[1], session, factorSecret, grantId, generation, roleState);
  return provided.length === expected.length && provided.toString('base64url') === match[2] && timingSafeEqual(provided, expected) ? expires : null;
}
// Parsing is pure; the caller MUST first enforce the bounded 10-second HTTP reader.
export function parsePlatformMfaCode(contentType:string|undefined,body:string):string|null{
  if(!/^application\/json(?:\s*;|$)/i.test(contentType??'')||Buffer.byteLength(body,'utf8')>1024)return null;
  try{
    const value:unknown=JSON.parse(body);
    if(!value||typeof value!=='object'||Array.isArray(value)||!('code'in value)
       ||typeof value.code!=='string'||!/^\d{6}$/.test(value.code))return null;
    return value.code;
  }catch{return null;}
}


export async function authorizePlatform(req: IncomingMessage, res: ServerResponse, service: Service, required?: string): Promise<{ session: Session; permissions: string[]; grantId: string; mfaGeneration: string; roleState: string; proofExpiresAt: number; limited:boolean } | null> {
  try {
    const session = await sessionFor(req, res, service);
    if (!session) { respond(res, 401, 'UNAUTHENTICATED'); return null; }
    const factor = await factorFor(service, session.user.id);
    if (!factor || !factor.permissions.length || (required && !factor.permissions.includes(required))) { respond(res, 403, 'FORBIDDEN'); return null; }
    const secret = signingSecret();
    if (!secret) { respond(res, 503, 'MFA_NOT_AVAILABLE'); return null; }
    if (!factor.enabled || !factor.secret || !factor.verified) {
      // An explicit skip grants only a small read-only console for one hour.
      // All write/tenant operations require an enrolled, verified TOTP.
      if (optionalMfaEligible(factor)) {
        const expires=readOptionalMfaProof(req.headers.cookie,session,factor,secret);
        if(expires!==null){
          const permissions=limitedPlatformPermissions(factor.permissions);
          if(required && !permissions.includes(required)){respond(res,428,'MFA_SETUP_REQUIRED');return null;}
          return {session,permissions,grantId:factor.grant_id,mfaGeneration:factor.mfa_generation,
            roleState:factor.role_state,proofExpiresAt:expires,limited:true};
        }
      }
      respond(res,428,'MFA_SETUP_REQUIRED');return null;
    }
    const proofExpiresAt=proofExpiration(req, secret, session, factor.secret, factor.grant_id, factor.mfa_generation, factor.role_state);
    if (proofExpiresAt===null) { respond(res, 428, 'MFA_REQUIRED'); return null; }
    return { session, permissions: factor.permissions, grantId: factor.grant_id, mfaGeneration: factor.mfa_generation, roleState: factor.role_state, proofExpiresAt, limited:false };
  } catch { respond(res, 503, 'UNAVAILABLE'); return null; }
}

export async function platformAccess(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  const access = await authorizePlatform(req, res, service);
  if (!access) return;
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify({ code: 'READY', permissions: access.permissions, viewerId: access.session.user.id, limited:access.limited }));
}

export async function platformOverview(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  const access = await authorizePlatform(req, res, service, 'platform.overview.read');
  if (!access) return;
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify({ code: 'READY', permissions: access.permissions }));
}

export async function platformEcosystems(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  if (!await authorizePlatform(req, res, service, 'platform.catalog.read')) return;
  try {
    const result = await service.pool.query(`SELECT e.id, e.name, e.description,
      COALESCE((SELECT json_agg(json_build_object('name', s.name) ORDER BY s.position)
        FROM public.platform_segment s WHERE s.ecosystem_id = e.id), '[]'::json) AS segments,
      COALESCE((SELECT json_agg(json_build_object('id', m.id, 'name', m.name) ORDER BY em.position)
        FROM public.platform_ecosystem_module em JOIN public.platform_module m ON m.id = em.module_id
        WHERE em.ecosystem_id = e.id), '[]'::json) AS modules
      FROM public.platform_ecosystem e ORDER BY e.position`);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify({ code: 'READY', ecosystems: result.rows }));
  } catch { respond(res, 503, 'UNAVAILABLE'); }
}

export async function platformCompanyOptions(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  const access = await authorizePlatform(req, res, service);
  if (!access) return;
  if (!access.permissions.some(permission => ['platform.companies.create','platform.companies.edit'].includes(permission))) return respond(res, 403, 'FORBIDDEN');
  try {
    const result = await service.pool.query(`SELECT e.id, e.name,
      COALESCE((SELECT json_agg(json_build_object('name', s.name) ORDER BY s.position)
        FROM public.platform_segment s WHERE s.ecosystem_id = e.id), '[]'::json) AS segments
      FROM public.platform_ecosystem e ORDER BY e.position`);
    res.writeHead(200, { 'content-type':'application/json', 'cache-control':'no-store', 'x-content-type-options':'nosniff' });
    res.end(JSON.stringify({ecosystems:result.rows}));
  } catch { respond(res, 503, 'UNAVAILABLE'); }
}

export async function platformRoles(req: IncomingMessage, res: ServerResponse, service: Service): Promise<void> {
  if (!await authorizePlatform(req, res, service, 'platform.access.read')) return;
  try {
    const result = await service.pool.query(`SELECT r.id, r.name, r.recovery_only AS "recoveryOnly",
      COALESCE(json_agg(json_build_object('code', p.code, 'description', p.description) ORDER BY p.code)
        FILTER (WHERE p.code IS NOT NULL), '[]'::json) AS permissions
      FROM public.platform_role r LEFT JOIN public.platform_role_permission rp ON rp.role_id=r.id
      LEFT JOIN public.platform_permission p ON p.code=rp.permission_code
      GROUP BY r.id ORDER BY r.name, r.id`);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify({ roles: result.rows }));
  } catch { respond(res, 503, 'UNAVAILABLE'); }
}

export async function verifyPlatformMfa(req: IncomingMessage, res: ServerResponse, service: Service, trustedOrigin: string): Promise<void> {
  if (req.headers.origin !== trustedOrigin) return respond(res, 403, 'FORBIDDEN_ORIGIN');
  try {
    const session = await sessionFor(req, res, service);
    if (!session) return respond(res, 401, 'UNAUTHENTICATED');
    const factor = await factorFor(service, session.user.id);
    if (!factor) return respond(res, 403, 'FORBIDDEN');
    const secret = signingSecret();
    if (!secret) return respond(res, 503, 'MFA_NOT_AVAILABLE');
    if (!factor.enabled || !factor.secret || !factor.verified) return respond(res, 428, 'MFA_SETUP_REQUIRED');
    // Protect step-up MFA from slow uploads and request-body resource exhaustion.
    if(!await prepareAuthBody(req,res))return;
    const code=parsePlatformMfaCode(req.headers['content-type'],(req as IncomingMessage&{body:string}).body);
    if (!code) return respond(res, 400, 'INVALID_REQUEST');
    if (!await allowedAttempt(service, session.user.id)) return respond(res, 429, 'TOO_MANY_ATTEMPTS');
    try { await service.auth.api.verifyTOTP({ headers: fromNodeHeaders(req.headers), body: { code, trustDevice: false } }); }
    catch (error) {
      if (error instanceof APIError && (error.status === 'UNAUTHORIZED' || error.status === 'BAD_REQUEST')) return respond(res, 401, 'INVALID_CODE');
      return respond(res, 503, 'UNAVAILABLE');
    }
    const current = await factorFor(service, session.user.id);
    if (!current || !current.enabled || !current.verified || current.secret !== factor.secret || current.grant_id !== factor.grant_id || current.mfa_generation !== factor.mfa_generation || current.role_state !== factor.role_state) return respond(res, 403, 'FORBIDDEN');
    const expires = String(Date.now() + proofLifetimeMs);
    const value = `${expires}.${signature(secret, expires, session, factor.secret, factor.grant_id, factor.mfa_generation, factor.role_state).toString('base64url')}`;
    const secure = authOriginPolicy(process.env.BETTER_AUTH_URL ?? '', trustedOrigin, process.env.NODE_ENV === 'production')?.secure ? '; Secure' : '';
    res.setHeader('Set-Cookie', [...(res.getHeader('Set-Cookie') as string[] | undefined ?? []), `${legacyCookieName}=; Path=/api/platform; HttpOnly; SameSite=Strict; Max-Age=0${secure}`, `${legacyCookieName}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`, `${cookieName}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=900${secure}`]);
    return respond(res, 200, 'VERIFIED');
  } catch { return respond(res, 503, 'UNAVAILABLE'); }
}

// Secret replacement is prohibited by the database, including during concurrent setup.
export async function guardTwoFactor(req: IncomingMessage, res: ServerResponse, service: Service, path: string, trustedOrigin: string): Promise<boolean> {
  if (req.headers.origin !== trustedOrigin) { respond(res, 403, 'FORBIDDEN_ORIGIN'); return false; }
  if (!['/api/auth/two-factor/enable', '/api/auth/two-factor/get-totp-uri', '/api/auth/two-factor/verify-totp'].includes(path)) { respond(res, 404, 'NOT_FOUND'); return false; }
  try {
    const session = await sessionFor(req, res, service);
    if (!session) {
      if (path.endsWith('/verify-totp')) return true; // Better Auth validates the pending login challenge.
      respond(res, 401, 'UNAUTHENTICATED'); return false;
    }
    const factor = await factorFor(service, session.user.id);
    if (!factor) { respond(res, 403, 'FORBIDDEN'); return false; }
    if (path.endsWith('/enable') && factor.secret) {
      respond(res, factor.verified ? 403 : 409, factor.verified ? 'FORBIDDEN' : 'MFA_SETUP_IN_PROGRESS'); return false;
    }
    if (path.endsWith('/get-totp-uri') && (!factor.secret || factor.verified)) { respond(res, 403, 'FORBIDDEN'); return false; }
    if (!await allowedAttempt(service, session.user.id)) { respond(res, 429, 'TOO_MANY_ATTEMPTS'); return false; }
    return true;
  } catch { respond(res, 503, 'UNAVAILABLE'); return false; }
}

/** User-initiated postponement of TOTP setup; never grants write permissions. */
export async function skipOptionalPlatformMfa(req:IncomingMessage,res:ServerResponse,service:Service,trustedOrigin:string):Promise<void>{
  if(req.headers.origin!==trustedOrigin){req.resume();return respond(res,403,'FORBIDDEN_ORIGIN');}
  try{
    const session=await sessionFor(req,res,service);
    if(!session){req.resume();return respond(res,401,'UNAUTHENTICATED');}
    const factor=await factorFor(service,session.user.id);
    if(!factor||!optionalMfaEligible(factor)){req.resume();return respond(res,403,'MFA_SKIP_NOT_ALLOWED');}
    const secret=signingSecret();
    if(!secret){req.resume();return respond(res,503,'MFA_NOT_AVAILABLE');}
    if(!await prepareAuthBody(req,res))return;
    let body:unknown;
    try{body=JSON.parse((req as IncomingMessage&{body:string}).body) as unknown;}catch{return respond(res,400,'INVALID_REQUEST');}
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)
      return respond(res,400,'INVALID_REQUEST');
    const check=await factorFor(service,session.user.id);
    if(!check||!optionalMfaEligible(check)||check.grant_id!==factor.grant_id||check.mfa_generation!==factor.mfa_generation
      ||check.role_state!==factor.role_state)return respond(res,403,'MFA_SKIP_NOT_ALLOWED');
    const proof=createOptionalMfaProof(session,check,secret);
    const secure=authOriginPolicy(process.env.BETTER_AUTH_URL??'',trustedOrigin,process.env.NODE_ENV==='production')?.secure?'; Secure':'';
    res.setHeader('Set-Cookie',[...(res.getHeader('Set-Cookie') as string[]|undefined??[]),
      optionalMfaCookieName+'='+proof+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age=3600'+secure]);
    return respond(res,200,'READ_ONLY');
  }catch{return respond(res,503,'UNAVAILABLE');}
}
