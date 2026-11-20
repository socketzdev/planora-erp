import { createServer } from 'node:http'
import { hashPassword, validatePassword, verifyPassword, withPasswordSlot } from './password.mjs'
import { createRecoveryCodes, createTotpSecret, encryptSecret, decryptSecret, matchingTotpStep, recoveryCodeHash, totpUrl } from './mfa.mjs'
import {
  actionBuckets, audit, consumeFactor, createSession, currentUser, deleteSession, isLoginBlocked,
  loginBuckets, normalizeEmail, publicUser, recordFailure, requestIp,
  resetAccountLimit, resetActionUserLimit, revokeAllSessions, pruneOldData,
} from './store.mjs'
import { inTransaction } from './db.mjs'
import {
  normalizeWhatsappPhone, whatsappEnabled, startWhatsappOtp, finishWhatsappOtp, unlinkWhatsapp,
  dispatchWhatsappOutbox, sendViaMeta,
} from './whatsapp.mjs'
import { adminOverview, createCompany, listCompanies, listCompanyActivity, updateCompanyStatus, getAdminCompanyDetails } from './admin.mjs'
import { billingOverview, changeSubscription, expireSubscriptions } from './subscriptions.mjs'
import { queueRecoveryNotices, grantRecoveryGrace } from './billing-recovery.mjs'
import { saveBillingPlan, archiveBillingPlan, listBillingPlans } from './billing-plans.mjs'
import { parseCompanyExportFilters, writeCompaniesCsv } from './integrations.mjs'
import { tenantContext, listAccessibleCompanies, readTenantSettings, updateTenantSettings, updateAdminCompanyTimezone, adminTenantSummary } from './tenancy.mjs'
import { teamActor, listTeam, createInvitation, invitationDetails, acceptInvitation, startOwnerEnrollment, invalidateOwnerEnrollment, preflightOwnerEnrollment, changeMember, cancelInvitation } from './team.mjs'
import { provisionWorkspace, workspaceStatus } from './provisioning.mjs'
import { listPlatformAdmins, grantPlatformAdmin, setPlatformAdminRole, revokePlatformAdmin } from './platform-team.mjs'
import {
  listPlatformInvitations, createPlatformInvitation, revokePlatformInvitation,
  previewPlatformInvitation, startPlatformInviteOtp, invalidatePlatformInviteOtp,
  preflightPlatformInviteOtp, acceptPlatformInvitation,
  invalidateOwnerPlatformInvitations,
} from './platform-invitations.mjs'

const DUMMY_PASSWORD_HASH = 'scrypt$v1$4707d8065d23fc6a27a316931e40e8e8$a9884adecf1024a46e9efeb990fc8b2900eaacd4bf6a26fdae1bc2a609ebb9281a3f8786c9c6450ac943528cf09927d20e4bdb27f09bb4ffc67aaaf9c0ebe87e'
const COOKIE_AGE = 7 * 24 * 60 * 60
const MAX_BODY_BYTES = 8192

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}

function respond(res, status, body = null) {
  if (res.destroyed || res.headersSent) return
  res.statusCode = status
  if (body !== null) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(body))
  } else res.end()
}

function cookieName(config) { return config.mode === 'production' ? '__Host-planora_session' : 'planora_session' }
function setSessionCookie(res, token, config) {
  const secure = config.mode === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `${cookieName(config)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${COOKIE_AGE}${secure}`)
}
function clearSessionCookie(res, config) {
  const secure = config.mode === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `${cookieName(config)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`)
}
function getSessionCookie(req, config) {
  const cookieHeader = req.headers.cookie
  if (typeof cookieHeader !== 'string') return null
  for (const entry of cookieHeader.split(';')) {
    const [name, ...value] = entry.trim().split('=')
    if (name === cookieName(config)) return value.join('=')
  }
  return null
}

async function readJson(req) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(String(req.headers['content-type'] ?? ''))) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envie JSON no corpo da requisição.')
  }
  if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Corpo de requisição muito grande.')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Corpo de requisição muito grande.')
    chunks.push(chunk)
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
    const parsed = JSON.parse(text)
    if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('not an object')
    return parsed
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'JSON inválido.')
  }
}

function requireUser(db, req, config) {
  const current = currentUser(db, getSessionCookie(req, config))
  if (!current) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(current.id)
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
  // Internal-only credential, never serialized in API responses.
  return { ...user, sessionToken: getSessionCookie(req, config) }
}

function requireSuperadmin(db, req, config, capability = 'read') {
  const user = requireUser(db, req, config)
  if (user.role !== 'superadmin') throw new ApiError(403, 'FORBIDDEN', 'Acesso reservado ao Superadmin.')
  if (config.mode === 'production' && !user.mfa_secret_cipher)
    throw new ApiError(403, 'MFA_ENROLLMENT_REQUIRED', 'Configure o autenticador antes de acessar o Superadmin.')
  if (capability === 'write' && user.platform_role === 'viewer')
    throw new ApiError(403, 'ADMIN_READ_ONLY', 'Seu cargo permite apenas consultas.')
  return user
}

function presentUser(db, user, config) {
  const original = publicUser(user)
  const platformRole = original.role === 'superadmin' ? db.prepare('SELECT platform_role FROM users WHERE id=? AND active=1 AND role=\'superadmin\'').get(original.id)?.platform_role : null
  const mfaMandatory = config.mode === 'production' && original.role === 'superadmin'
  return { ...original, platformRole,
    mfaMandatory, mustEnrollMfa: mfaMandatory && !original.mfaEnabled }
}

// Password verification is asynchronous. Sessions and credentials may be revoked
// while scrypt runs, so every sensitive action must recheck the persisted state.
function requireFreshSensitiveUser(db, req, config, snapshot) {
  const latest = requireUser(db, req, config)
  if (latest.id !== snapshot.id ||
    latest.password_hash !== snapshot.password_hash ||
    latest.mfa_secret_cipher !== snapshot.mfa_secret_cipher ||
    latest.role !== snapshot.role || latest.platform_role !== snapshot.platform_role) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'A segurança da conta mudou. Entre novamente.')
  }
  return latest
}

function failCredentials() { throw new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail, senha ou código inválido.') }
function badInput() { throw new ApiError(400, 'INVALID_INPUT', 'Verifique os campos enviados.') }

async function verifyCurrentPassword(db, req, body, user, config) {
  if (typeof body.password !== 'string' || body.password.length > 1024) badInput()
  const buckets = actionBuckets(user, req, config, 'password')
  if (isLoginBlocked(db, buckets)) {
    throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Tente novamente mais tarde.')
  }
  const result = await withPasswordSlot(() => verifyPassword(body.password, user.password_hash))
  if (result.busy) throw new ApiError(429, 'TRY_LATER', 'Muitas solicitações. Tente novamente.')
  if (!result.value) {
    recordFailure(db, buckets)
    audit(db, 'auth.sensitive_password_failed', user.id)
    failCredentials()
  }
  resetActionUserLimit(db, user, config, 'password')
}

function requireSensitiveFactor(db, req, user, code, config) {
  if (!user.mfa_secret_cipher) return
  const buckets = actionBuckets(user, req, config, 'factor')
  if (isLoginBlocked(db, buckets)) {
    throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Tente novamente mais tarde.')
  }
  if (!consumeFactor(db, user, code, config)) {
    recordFailure(db, buckets)
    audit(db, 'auth.sensitive_factor_failed', user.id)
    failCredentials()
  }
  resetActionUserLimit(db, user, config, 'factor')
}

function returnNewSession(db, user) {
  // Do not expose an uncommitted session token in HTTP headers.
  return { token: createSession(db, user.id), user: publicUser(user) }
}

async function login(db, req, res, config, body) {
  const email = normalizeEmail(body.email)
  const password = body.password
  if (!email || typeof password !== 'string' || password.length > 1024) failCredentials()
  const buckets = loginBuckets(email, requestIp(req, config), config)
  if (isLoginBlocked(db, buckets)) throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Tente novamente mais tarde.')
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email)
  const result = await withPasswordSlot(() => verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH))
  if (result.busy) throw new ApiError(429, 'TRY_LATER', 'Muitas solicitações. Tente novamente.')
  if (!user || !result.value) {
    recordFailure(db, buckets)
    audit(db, 'auth.login_failed', user?.id ?? null)
    failCredentials()
  }
  // Re-read the row after scrypt to refuse stale passwords or MFA changes.
  const fresh = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(user.id)
  if (!fresh || fresh.password_hash !== user.password_hash ||
    fresh.mfa_secret_cipher !== user.mfa_secret_cipher) failCredentials()
  if (fresh.mfa_secret_cipher && typeof body.code !== 'string') {
    respond(res, 401, { code: 'MFA_REQUIRED', mfaRequired: true, message: 'Digite o código do autenticador.' })
    return
  }
  if (fresh.mfa_secret_cipher && !consumeFactor(db, fresh, body.code, config)) {
    recordFailure(db, buckets)
    audit(db, 'auth.mfa_failed', fresh.id)
    failCredentials()
  }
  // Also guard the session creation with SQLite's write lock. Another process
  // can change credentials between the first fresh read and this transaction.
  const response = inTransaction(db, () => {
    const latest = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(fresh.id)
    if (!latest || latest.password_hash !== user.password_hash ||
      latest.mfa_secret_cipher !== user.mfa_secret_cipher) failCredentials()
    resetAccountLimit(db, email, config)
    const session = returnNewSession(db, latest)
    audit(db, 'auth.login_success', latest.id)
    return session
  })
  // Headers are written only after COMMIT succeeds. A failed transaction
  // must never hand the browser a session token that was rolled back.
  setSessionCookie(res, response.token, config)
  respond(res, 200, { user: presentUser(db, response.user, config) })
}

async function changePassword(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  await verifyCurrentPassword(db, req, body, user, config)
  const fresh = requireFreshSensitiveUser(db, req, config, user)
  requireSensitiveFactor(db, req, fresh, body.code, config)
  try { validatePassword(body.newPassword) }
  catch { throw new ApiError(400, 'INVALID_PASSWORD', 'A nova senha precisa ter entre 12 e 128 caracteres.') }
  if (body.password === body.newPassword) throw new ApiError(400, 'PASSWORD_REUSE', 'Escolha uma senha diferente da atual.')
  const hashResult = await withPasswordSlot(() => hashPassword(body.newPassword))
  if (hashResult.busy) throw new ApiError(429, 'TRY_LATER', 'Muitas solicitações. Tente novamente.')
  const newHash = hashResult.value
  inTransaction(db, () => {
    requireFreshSensitiveUser(db, req, config, user)
    const updated = db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ? AND password_hash = ? AND active = 1')
      .run(newHash, Date.now(), user.id, user.password_hash)
    if (updated.changes !== 1) throw new ApiError(401, 'UNAUTHENTICATED', 'A segurança da conta mudou. Entre novamente.')
    revokeAllSessions(db, user.id)
    if (user.role === 'superadmin' && user.platform_role === 'owner')
      invalidateOwnerPlatformInvitations(db,user.id,user.id,'owner_password_changed')
    audit(db, 'auth.password_changed', user.id)
  })
  clearSessionCookie(res, config)
  respond(res, 204)
}

async function startMfa(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (user.mfa_secret_cipher) throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'O autenticador já está ativado.')
  await verifyCurrentPassword(db, req, body, user, config)
  requireFreshSensitiveUser(db, req, config, user)
  const secret = createTotpSecret()
  const expiresAt = Date.now() + 10 * 60 * 1000
  inTransaction(db, () => {
    const latest = requireFreshSensitiveUser(db, req, config, user)
    if (latest.mfa_secret_cipher) throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'O autenticador já está ativado.')
    db.prepare('UPDATE users SET mfa_pending_cipher = ?, mfa_pending_until = ? WHERE id = ?')
      .run(encryptSecret(secret, config.encryptionKey), expiresAt, user.id)
    audit(db, 'auth.mfa_enrollment_started', user.id)
  })
  respond(res, 200, { secret, otpauthUrl: totpUrl(user.email, secret), expiresInSeconds: 600 })
}

function confirmMfa(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (user.mfa_secret_cipher) throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'O autenticador já está ativado.')
  if (!user.mfa_pending_cipher || !user.mfa_pending_until || user.mfa_pending_until < Date.now()) {
    throw new ApiError(400, 'MFA_NOT_STARTED', 'Inicie a configuração do autenticador novamente.')
  }
  const buckets = actionBuckets(user, req, config, 'enrollment')
  if (isLoginBlocked(db, buckets)) {
    throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Inicie novamente mais tarde.')
  }
  const secret = decryptSecret(user.mfa_pending_cipher, config.encryptionKey)
  const step = matchingTotpStep(secret, body.code)
  if (step === null) {
    recordFailure(db, buckets)
    audit(db, 'auth.mfa_enrollment_failed', user.id)
    if (isLoginBlocked(db, buckets)) {
      db.prepare('UPDATE users SET mfa_pending_cipher = NULL, mfa_pending_until = NULL WHERE id = ?').run(user.id)
      audit(db, 'auth.mfa_enrollment_blocked', user.id)
    }
    failCredentials()
  }
  resetActionUserLimit(db, user, config, 'enrollment')
  const codes = createRecoveryCodes()
  const session = inTransaction(db, () => {
    // A second process may have confirmed, cancelled or replaced this pending
    // enrollment after we validated its TOTP. Never promote a stale secret.
    const latest = requireFreshSensitiveUser(db, req, config, user)
    if (latest.mfa_secret_cipher || latest.mfa_pending_cipher !== user.mfa_pending_cipher ||
        latest.mfa_pending_until !== user.mfa_pending_until || latest.mfa_pending_until < Date.now()) {
      throw new ApiError(409, 'MFA_ENROLLMENT_CHANGED', 'A configuração mudou. Inicie novamente.')
    }
    db.prepare(`UPDATE users SET mfa_secret_cipher = mfa_pending_cipher, mfa_pending_cipher = NULL,
      mfa_pending_until = NULL, mfa_last_step = ? WHERE id = ?`).run(step, user.id)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    const insert = db.prepare('INSERT INTO recovery_codes(user_id, code_hash) VALUES (?, ?)')
    for (const code of codes) insert.run(user.id, recoveryCodeHash(code, config.encryptionKey))
    revokeAllSessions(db, user.id)
    if (user.role === 'superadmin' && user.platform_role === 'owner')
      invalidateOwnerPlatformInvitations(db,user.id,user.id,'owner_mfa_enabled')
    audit(db, 'auth.mfa_enabled', user.id)
    return createSession(db, user.id)
  })
  setSessionCookie(res, session, config)
  respond(res, 200, { recoveryCodes: codes, message: 'Guarde estes códigos em local seguro. Não serão mostrados novamente.' })
}

async function disableMfa(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (config.mode === 'production' && user.role === 'superadmin')
    throw new ApiError(403, 'MFA_MANDATORY', 'O Superadmin deve manter o autenticador ativo.')
  if (!user.mfa_secret_cipher) throw new ApiError(400, 'MFA_NOT_ENABLED', 'Autenticador não está ativado.')
  await verifyCurrentPassword(db, req, body, user, config)
  const fresh = requireFreshSensitiveUser(db, req, config, user)
  requireSensitiveFactor(db, req, fresh, body.code, config)
  const token = inTransaction(db, () => {
    requireFreshSensitiveUser(db, req, config, user)
    db.prepare(`UPDATE users SET mfa_secret_cipher = NULL, mfa_pending_cipher = NULL,
      mfa_pending_until = NULL, mfa_last_step = -1 WHERE id = ?`).run(user.id)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    revokeAllSessions(db, user.id)
    if (user.role === 'superadmin' && user.platform_role === 'owner')
      invalidateOwnerPlatformInvitations(db,user.id,user.id,'owner_mfa_disabled')
    audit(db, 'auth.mfa_disabled', user.id)
    return createSession(db, user.id)
  })
  setSessionCookie(res, token, config)
  respond(res, 200, { mfaEnabled: false })
}

async function rotateRecoveryCodes(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (!user.mfa_secret_cipher) throw new ApiError(400, 'MFA_NOT_ENABLED', 'Autenticador não está ativado.')
  await verifyCurrentPassword(db, req, body, user, config)
  const fresh = requireFreshSensitiveUser(db, req, config, user)
  requireSensitiveFactor(db, req, fresh, body.code, config)
  const codes = createRecoveryCodes()
  inTransaction(db, () => {
    requireFreshSensitiveUser(db, req, config, user)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    const insert = db.prepare('INSERT INTO recovery_codes(user_id, code_hash) VALUES (?, ?)')
    for (const code of codes) insert.run(user.id, recoveryCodeHash(code, config.encryptionKey))
    if (user.role === 'superadmin' && user.platform_role === 'owner')
      invalidateOwnerPlatformInvitations(db,user.id,user.id,'owner_recovery_rotated')
    audit(db, 'auth.mfa_recovery_rotated', user.id)
  })
  respond(res, 200, { recoveryCodes: codes })
}

async function logoutAll(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  await verifyCurrentPassword(db, req, body, user, config)
  const fresh = requireFreshSensitiveUser(db, req, config, user)
  requireSensitiveFactor(db, req, fresh, body.code, config)
  inTransaction(db, () => {
    requireFreshSensitiveUser(db, req, config, user)
    revokeAllSessions(db, user.id)
    if (user.role === 'superadmin' && user.platform_role === 'owner')
      invalidateOwnerPlatformInvitations(db,user.id,user.id,'owner_logout_all')
    audit(db, 'auth.sessions_revoked', user.id)
  })
  clearSessionCookie(res, config)
  respond(res, 204)
}

export function createApiServer({ config, db }) {
  let requestCount = 0
  // Outbox is persistent. Periodic dispatch resumes OTP sends after restart
  // without ever waiting for Meta inside a public login HTTP request.
  let dispatching = false
  const outboxTimer = whatsappEnabled(config) ? setInterval(() => {
    if (dispatching) return
    dispatching = true
    void dispatchWhatsappOutbox(db, config)
      .catch(() => { /* Transient SQLite error: retry on the next poll. */ })
      .finally(() => { dispatching = false })
  }, config.mode === 'test' ? 10 : 400) : null
  outboxTimer?.unref()
  // Licenses expire even without payment-provider webhooks. Access checks are
  // time-derived too, so a paused worker never extends an expired license.
  const billingTimer = setInterval(() => {
    try { expireSubscriptions(db); queueRecoveryNotices(db) }
    catch { /* Retry on next tick; never grant access on worker failure. */ }
  }, 60_000)
  billingTimer.unref()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    if (config.mode === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    try {
      const requestUrl = new URL(req.url ?? '/', 'http://localhost')
      const path = requestUrl.pathname
      if (path === '/api/health' && req.method === 'GET') {
        db.prepare('SELECT 1').get()
        respond(res, 200, { ok: true })
        return
      }
      // Only explicitly enrolled members can read tenant-private data.
      // Tenant resources never use Superadmin privilege as an implicit bypass.
      if (path === '/api/tenants' && req.method === 'GET') {
        const user = requireUser(db, req, config)
        respond(res, 200, { companies: listAccessibleCompanies(db, user) })
        return
      }

      // Keep invitation bearer tokens out of HTTP request targets and reverse-proxy logs.
      // The browser fragment is never transmitted with the page request; preview uses JSON.
      if (path === '/api/team/invitations/preview' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const body = await readJson(req)
        if (Object.keys(body).length !== 1 || typeof body.token !== 'string' ||
          !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
        const invitation = invitationDetails(db, body.token)
        if (!invitation) throw new ApiError(404, 'INVITE_UNAVAILABLE', 'Convite inválido ou expirado.')
        respond(res, 200, { invitation: { ...invitation,
          requiresWhatsappVerification: config.mode === 'production' && invitation.requiresWhatsappVerification,
          selfRegistrationAllowed: config.mode !== 'production' ||
            (invitation.role === 'owner' && invitation.requiresWhatsappVerification && whatsappEnabled(config))
        } })
        return
      }
      if (path === '/api/team/invitations/otp/start' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body = await readJson(req)
        if (Object.keys(body).length!==1 || typeof body.token!=='string' ||
          !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
        const issue = startOwnerEnrollment(db,config,body.token)
        if (issue.error) {
          const status = issue.error==='WHATSAPP_UNAVAILABLE' ? 503 : issue.error==='TRY_LATER' ? 429 :
            ['INVITE_LOGIN_REQUIRED','WHATSAPP_PHONE_IN_USE'].includes(issue.error) ? 409 : 404
          throw new ApiError(status,issue.error,'Não foi possível enviar o código agora.')
        }
        try { await sendViaMeta(config,issue.phone,issue.code) }
        catch {
          invalidateOwnerEnrollment(db,body.token,issue.hash)
          throw new ApiError(503,'WHATSAPP_DELIVERY_FAILED','Não foi possível enviar o código. Tente novamente mais tarde.')
        }
        respond(res,200,{message:'Código de verificação enviado.'})
        return
      }
      if (path === '/api/team/invitations/accept' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const body = await readJson(req)
        if (typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
          !Object.keys(body).every(key => ['token','password','code'].includes(key))) badInput()
        const current = currentUser(db, getSessionCookie(req,config))
        if (current) current.sessionToken = getSessionCookie(req,config)
        // Existing accounts must authenticate first. No account takeovers via invite links.
        const preview = invitationDetails(db,body.token)
        if (!preview) throw new ApiError(404,'INVITE_UNAVAILABLE','Convite inválido ou expirado.')
        if (!current && db.prepare('SELECT 1 FROM users WHERE email=?').get(preview.email)) {
          throw new ApiError(409,'INVITE_LOGIN_REQUIRED','Entre na conta existente antes de aceitar.')
        }
        // Invite possession does not prove control of the recipient e-mail.
        // Until verification exists, production only admits pre-created accounts.
        if (!current && config.mode === 'production' &&
          !(preview.role === 'owner' && preview.requiresWhatsappVerification && whatsappEnabled(config))) {
          throw new ApiError(403, 'INVITE_IDENTITY_VERIFICATION_REQUIRED',
            'Cadastro indisponível sem verificação independente da identidade.')
        }
        if (current && body.code !== undefined) badInput()
        if (!current && config.mode==='production' && (typeof body.code!=='string' || !/^\d{6}$/.test(body.code)))
          throw new ApiError(403,'INVALID_OWNER_OTP','Confirme o código de seis dígitos enviado pelo WhatsApp.')
        let passwordHash = null
        if (!current) {
          try { validatePassword(body.password) }
          catch { throw new ApiError(400,'INVALID_PASSWORD','Defina uma senha entre 12 e 128 caracteres.') }
          if (config.mode === 'production') {
            const check = preflightOwnerEnrollment(db,config,body.token,body.code)
            if (check.error) throw new ApiError(403,'INVALID_OWNER_OTP','Confirme o código de seis dígitos enviado pelo WhatsApp.')
          }
          const hashResult = await withPasswordSlot(() => hashPassword(body.password))
          if (hashResult.busy) throw new ApiError(429,'TRY_LATER','Muitas solicitações. Tente novamente.')
          passwordHash = hashResult.value
        } else if (body.password !== undefined) badInput()
        const result = acceptInvitation(db,body.token,current,passwordHash,{config,code:body.code})
        if (result.error) {
          const status = ['INVALID_OWNER_OTP','INVITE_IDENTITY_VERIFICATION_REQUIRED'].includes(result.error) ? 403 :
            result.error==='WHATSAPP_PHONE_IN_USE' ? 409 : result.error==='INVITE_EMAIL_MISMATCH' || result.error==='ALREADY_MEMBER' ||
            result.error==='INVITE_LOGIN_REQUIRED' ? 409 : result.error==='UNAUTHENTICATED' ? 401 :
            result.error==='INVITE_PASSWORD_REQUIRED' ? 400 : 404
          throw new ApiError(status,result.error,'Não foi possível aceitar o convite.')
        }
        respond(res,201,{ membership:result })
        return
      }
      // Platform invitation tokens live in the URL fragment and cross the wire only as JSON.
      // Receiving a link alone NEVER grants a Superadmin role.
      if (path === '/api/platform/invitations/preview' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body=await readJson(req)
        if (Object.keys(body).join(',')!=='token' || typeof body.token!=='string' ||
          !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
        const result=previewPlatformInvitation(db,body.token,config)
        if(result.error) throw new ApiError(404,result.error,'Convite expirado ou indisponível.')
        respond(res,200,result)
        return
      }
      if (path === '/api/platform/invitations/otp/start' && req.method === 'POST') {
        if(req.headers.origin!==config.origin) throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body=await readJson(req)
        if(Object.keys(body).join(',')!=='token' || typeof body.token!=='string' ||
          !/^[A-Za-z0-9_-]{43}$/.test(body.token)) badInput()
        const issued=startPlatformInviteOtp(db,config,body.token)
        if(issued.error){
          const status=issued.error==='WHATSAPP_UNAVAILABLE' ? 503 :
            issued.error==='TRY_LATER' ? 429 :
            issued.error==='INVITE_LOGIN_REQUIRED'||issued.error==='WHATSAPP_PHONE_IN_USE' ? 409 : 404
          throw new ApiError(status,issued.error,'Não foi possível enviar um código agora.')
        }
        try { await sendViaMeta(config,issued.phone,issued.code) }
        catch {
          invalidatePlatformInviteOtp(db,body.token,issued.digest)
          throw new ApiError(503,'WHATSAPP_DELIVERY_FAILED','Falha ao enviar o código. Tente mais tarde.')
        }
        respond(res,200,{message:'Código de verificação solicitado ao WhatsApp.'})
        return
      }
      if (path === '/api/platform/invitations/accept' && req.method === 'POST') {
        if(req.headers.origin!==config.origin) throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body=await readJson(req)
        if(typeof body.token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
          Object.keys(body).some(key=>!['token','password','code'].includes(key))) badInput()
        const preview=previewPlatformInvitation(db,body.token,config)
        if(preview.error) throw new ApiError(404,'INVITE_UNAVAILABLE','Convite expirado ou indisponível.')
        const current=currentUser(db,getSessionCookie(req,config))
        if(preview.invitation.existingAccount){
          // The recipient authenticates as their existing account, not as the inviter.
          if(!current || current.email.toLowerCase()!==preview.invitation.email.toLowerCase())
            throw new ApiError(409,'INVITE_LOGIN_REQUIRED','Entre na conta indicada no convite antes de aceitar.')
          const user=requireUser(db,req,config)
          await verifyCurrentPassword(db,req,body,user,config)
          const fresh=requireFreshSensitiveUser(db,req,config,user)
          requireSensitiveFactor(db,req,fresh,body.code,config)
          requireFreshSensitiveUser(db,req,config,user)
          const accepted=acceptPlatformInvitation(db,body.token,user,null,config)
          if(accepted.error)throw new ApiError(409,accepted.error,'Não foi possível aceitar o convite.')
          const token=createSession(db,accepted.userId)
          setSessionCookie(res,token,config)
          const activated=db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(accepted.userId)
          respond(res,201,{accepted:{role:accepted.role,registered:false},user:presentUser(db,activated,config)})
          return
        }
        if(current)throw new ApiError(409,'INVITE_EMAIL_MISMATCH','Saia da conta atual para criar a conta convidada.')
        if(!preview.invitation.signupAllowed) throw new ApiError(503,'WHATSAPP_UNAVAILABLE',
          'Verificação independente de telefone indisponível. Não é permitido cadastrar administradores só com um link.')
        if(typeof body.code!=='string' || !/^\d{6}$/.test(body.code))
          throw new ApiError(403,'INVALID_INVITE_OTP','Confirme o código recebido pelo WhatsApp.')
        const otp=preflightPlatformInviteOtp(db,config,body.token,body.code)
        if(otp.error) throw new ApiError(403,otp.error,'Código inválido ou expirado.')
        try { validatePassword(body.password) }
        catch { throw new ApiError(400,'INVALID_PASSWORD','A senha deve ter entre 12 e 128 caracteres.') }
        const hashed=await withPasswordSlot(()=>hashPassword(body.password))
        if(hashed.busy)throw new ApiError(429,'TRY_LATER','Muitas solicitações simultâneas.')
        const accepted=acceptPlatformInvitation(db,body.token,null,hashed.value,config,body.code)
        if(accepted.error){
          const status=accepted.error==='INVALID_INVITE_OTP' || accepted.error==='INVITE_IDENTITY_VERIFICATION_REQUIRED' ? 403 :
            ['INVITE_LOGIN_REQUIRED','INVITE_EMAIL_MISMATCH','WHATSAPP_PHONE_IN_USE'].includes(accepted.error) ? 409 : 404
          throw new ApiError(status,accepted.error,'Não foi possível aceitar o convite.')
        }
        const sessionToken=createSession(db,accepted.userId)
        setSessionCookie(res,sessionToken,config)
        const activated=db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(accepted.userId)
        respond(res,201,{accepted:{role:accepted.role,registered:true},user:presentUser(db,activated,config)})
        return
      }
      const platformInvitationRoute=/^\/api\/admin\/team\/invitations(?:\/([a-f0-9]{64}))?$/i.exec(path)
      if (platformInvitationRoute && ['GET','POST','DELETE'].includes(req.method)) {
        const user=requireSuperadmin(db,req,config)
        if(user.platform_role!=='owner')throw new ApiError(403,'PLATFORM_TEAM_FORBIDDEN','Somente o proprietário gerencia convites administrativos.')
        const id=platformInvitationRoute[1] ?? null
        if(req.method==='GET' && !id){
          const result=listPlatformInvitations(db,user.id,requestUrl.searchParams,config)
          if(result.error)throw new ApiError(400,result.error,'Filtros de convites inválidos.')
          respond(res,200,result)
          return
        }
        if(req.headers.origin!==config.origin)throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body=await readJson(req)
        const keys=Object.keys(body).sort().join(',')
        if(req.method==='POST' && !id){
          if(!['email,password,role','code,email,password,role',
            'email,password,phone,role','code,email,password,phone,role'].includes(keys))badInput()
        }else if(req.method==='DELETE' && id){
          if(!['password','code,password'].includes(keys))badInput()
        }else throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
        await verifyCurrentPassword(db,req,body,user,config)
        const fresh=requireFreshSensitiveUser(db,req,config,user)
        requireSensitiveFactor(db,req,fresh,body.code,config)
        requireFreshSensitiveUser(db,req,config,user)
        const result=req.method==='POST'
          ? createPlatformInvitation(db,user.id,body,config,user.sessionToken)
          : revokePlatformInvitation(db,user.id,id,config,user.sessionToken)
        if(result.error){
          const status=result.error==='UNAUTHENTICATED' ? 401 : result.error==='PLATFORM_TEAM_FORBIDDEN' ? 403 :
            result.error==='INVITE_UNAVAILABLE' ? 404 :
            result.error==='INVITE_LIMIT' ? 429 :
            ['ALREADY_ADMIN','ACCOUNT_INACTIVE','WHATSAPP_PHONE_IN_USE'].includes(result.error) ? 409 :
            result.error==='WHATSAPP_UNAVAILABLE' ? 503 : 400
          const message=result.error==='PHONE_REQUIRED'
            ? 'Para convidar uma conta nova, informe o WhatsApp que será verificado.'
            : result.error==='WHATSAPP_UNAVAILABLE'
              ? 'Configure a integração Meta WhatsApp antes de cadastrar novos administradores.'
              : 'Não foi possível atualizar o convite administrativo.'
          throw new ApiError(status,result.error,message)
        }
        respond(res,req.method==='POST' ? 201 : 200,result)
        return
      }
      // Platform administration is independent of each company's tenant team.
      const platformTeamRoute = /^\/api\/admin\/team(?:\/([a-f0-9-]{36}))?$/i.exec(path)
      if (platformTeamRoute && ['GET','POST','PATCH','DELETE'].includes(req.method)) {
        const user = requireSuperadmin(db,req,config)
        const targetId = platformTeamRoute[1] ?? null
        if (req.method === 'GET' && !targetId) {
          const result = listPlatformAdmins(db,requestUrl.searchParams)
          if (result.error) throw new ApiError(400,result.error,'Filtros inválidos.')
          respond(res,200,{...result,canManage:user.platform_role==='owner',myRole:user.platform_role})
          return
        }
        if (user.platform_role !== 'owner')
          throw new ApiError(403,'PLATFORM_TEAM_FORBIDDEN','Somente o proprietário da plataforma gerencia administradores.')
        if (req.headers.origin !== config.origin)
          throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const body = await readJson(req)
        const keys = Object.keys(body).sort().join(',')
        if (req.method==='POST' && !targetId) {
          if (keys!=='email,password,role' && keys!=='code,email,password,role') badInput()
        } else if (req.method==='PATCH' && targetId) {
          if (keys!=='password,role' && keys!=='code,password,role') badInput()
        } else if (req.method==='DELETE' && targetId) {
          if (keys!=='password' && keys!=='code,password') badInput()
        } else throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
        await verifyCurrentPassword(db,req,body,user,config)
        const fresh = requireFreshSensitiveUser(db,req,config,user)
        requireSensitiveFactor(db,req,fresh,body.code,config)
        requireFreshSensitiveUser(db,req,config,user)
        const result = req.method==='POST' ? grantPlatformAdmin(db,user.id,body.email,body.role,config,user.sessionToken)
          : req.method==='PATCH' ? setPlatformAdminRole(db,user.id,targetId,body.role,config,user.sessionToken)
          : revokePlatformAdmin(db,user.id,targetId,config,user.sessionToken)
        if (result.error) {
          const code = result.error
          const status = code==='UNAUTHENTICATED' ? 401 : code==='PLATFORM_TEAM_FORBIDDEN'||code==='SELF_CHANGE_FORBIDDEN' ? 403 :
            code==='ACCOUNT_NOT_FOUND'||code==='ADMIN_NOT_FOUND' ? 404 :
            code==='ALREADY_ADMIN'||code==='LAST_PLATFORM_OWNER' ? 409 : 400
          throw new ApiError(status,code,
            code==='ACCOUNT_NOT_FOUND' ? 'A conta deve existir e estar ativa antes de receber acesso administrativo.' :
            code==='ALREADY_ADMIN' ? 'Essa conta já é administradora.' :
            code==='LAST_PLATFORM_OWNER' ? 'Mantenha ao menos um proprietário ativo.' :
            'Não foi possível atualizar a equipe administrativa.')
        }
        respond(res,req.method==='POST' ? 201 : 200,result)
        return
      }
      // The same team service powers Superadmin and company owners/managers.
      // A platform admin may manage membership, but has no bypass to tenant-private data.
      const teamRoute = /^\/api\/(admin\/companies|tenants)\/([a-f0-9-]{36})\/team(?:\/(members|invitations)\/([a-f0-9-]{36}|[a-f0-9]{64}))?$/i.exec(path)
      if (teamRoute && ['GET','POST','PATCH','DELETE'].includes(req.method)) {
        const adminRoute = teamRoute[1]==='admin/companies'
        const user = adminRoute ? requireSuperadmin(db,req,config,req.method==='GET'?'read':'write') : requireUser(db,req,config)
        const actor = teamActor(db, adminRoute ? { ...user, requireMfa: config.mode === 'production' } : user, teamRoute[2], adminRoute)
        if (!actor) throw new ApiError(404,'TEAM_NOT_FOUND','Equipe não encontrada.')
        const action = teamRoute[3] ?? null, targetId = teamRoute[4] ?? null
        if (req.method === 'GET' && !action) {
          respond(res,200,listTeam(db,actor.companyId))
          return
        }
        if (req.method!=='GET' && req.headers.origin!==config.origin)
          throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        let result
        if (req.method==='POST' && !action) {
          const body = await readJson(req)
          result = createInvitation(db,actor,body)
          if (result.invitation) { respond(res,201,result); return }
        } else if (req.method==='PATCH' && action==='members' && targetId?.length===36) {
          const body = await readJson(req)
          if (!body || Object.keys(body).length!==1 || typeof body.role!=='string') badInput()
          result = changeMember(db,actor,targetId,body.role)
        } else if (req.method==='DELETE' && action==='members' && targetId?.length===36) {
          result = changeMember(db,actor,targetId,null)
        } else if (req.method==='DELETE' && action==='invitations' && targetId?.length===64) {
          result = cancelInvitation(db,actor,targetId)
        } else {
          throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
        }
        if (result.error) {
          const code = result.error
          const status = code==='UNAUTHENTICATED' ? 401 : code==='TEAM_FORBIDDEN' || code==='TEAM_SELF_CHANGE_FORBIDDEN' ? 403 :
            code==='MEMBER_NOT_FOUND' || code==='INVITE_UNAVAILABLE' ? 404 :
            code==='ALREADY_MEMBER' || code==='LAST_OWNER' ? 409 :
            code==='INVITE_LIMIT' ? 429 : 400
          throw new ApiError(status,code,'Não foi possível atualizar a equipe.')
        }
        respond(res,200,result)
        return
      }
      const tenantWorkspacePath = /^\/api\/tenants\/([a-f0-9-]{36})\/workspace$/i.exec(path)
      if (tenantWorkspacePath && req.method === 'GET') {
        const user = requireUser(db,req,config)
        const tenant = tenantContext(db,user,tenantWorkspacePath[1])
        if (!tenant) throw new ApiError(404,'TENANT_NOT_FOUND','Empresa não encontrada.')
        respond(res,200,{workspace:workspaceStatus(db,tenant.companyId)})
        return
      }
      const tenantSettingsPath = /^\/api\/tenants\/([a-f0-9-]{36})\/settings$/i.exec(path)
      if (tenantSettingsPath && (req.method === 'GET' || req.method === 'PATCH')) {
        if (req.method === 'PATCH' && req.headers.origin !== config.origin) {
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        }
        const user = requireUser(db, req, config)
        const tenant = tenantContext(db, user, tenantSettingsPath[1])
        // Use the same 404 for nonexistent or inaccessible company IDs.
        if (!tenant) throw new ApiError(404, 'TENANT_NOT_FOUND', 'Empresa não encontrada.')
        if (req.method === 'GET') {
          const settings = readTenantSettings(db, tenant)
          if (!settings) throw new ApiError(404, 'TENANT_SETTINGS_NOT_FOUND', 'Configuração indisponível.')
          respond(res, 200, { settings })
        } else {
          const body = await readJson(req)
          const result = updateTenantSettings(db, tenant, user, body)
          if (result.error) {
            const code = result.error
            const status = code === 'UNAUTHENTICATED' ? 401 : code === 'TENANT_READ_ONLY' ? 403 : code === 'TENANT_NOT_FOUND' ||
              code === 'TENANT_SETTINGS_NOT_FOUND' ? 404 : 400
            throw new ApiError(status, code, 'Não foi possível atualizar as configurações.')
          }
          respond(res, 200, result)
        }
        return
      }
      const provisionPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/provision$/i.exec(path)
      if (provisionPath && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const user = requireSuperadmin(db,req,config,'write')
        const body = await readJson(req)
        if (Object.keys(body).length !== 0) badInput()
        const result = provisionWorkspace(db,user,provisionPath[1],config)
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'COMPANY_NOT_FOUND' ? 404 : 409
          throw new ApiError(status,result.error,'Não foi possível preparar o ambiente.')
        }
        respond(res,result.replayed ? 200 : 201,result)
        return
      }
      // Explicit, scoped Superadmin inspection. A company UUID alone is never an
      // authorization grant, and this route never creates a tenant session.
      const companyDetailsPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/details$/i.exec(path)
      if (companyDetailsPath && req.method === 'GET') {
        requireSuperadmin(db,req,config)
        const details = getAdminCompanyDetails(db,companyDetailsPath[1])
        if (!details) throw new ApiError(404,'COMPANY_NOT_FOUND','Empresa não encontrada.')
        respond(res,200,{details})
        return
      }
      const adminSettingsPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/settings$/i.exec(path)
      if (adminSettingsPath && req.method === 'PATCH') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403,'ORIGIN_REJECTED','Origem não permitida.')
        const user=requireSuperadmin(db,req,config,'write')
        const body=await readJson(req)
        const result=updateAdminCompanyTimezone(db,user,adminSettingsPath[1],body,config)
        if (result.error) {
          const status=result.error==='UNAUTHENTICATED'?401:result.error==='ADMIN_READ_ONLY'?403:
            result.error==='COMPANY_NOT_FOUND'?404:400
          throw new ApiError(status,result.error,'Não foi possível atualizar o fuso horário.')
        }
        respond(res,200,result)
        return
      }
      const adminIsolationPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/isolation$/i.exec(path)
      if (adminIsolationPath && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const details = adminTenantSummary(db, adminIsolationPath[1])
        if (!details) throw new ApiError(404, 'COMPANY_NOT_FOUND', 'Empresa não encontrada.')
        respond(res, 200, { isolation: { ...details, workspace: workspaceStatus(db,details.companyId) } })
        return
      }
      if (path === '/api/admin/billing' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const numeric = (key, fallback) => {
          const value = requestUrl.searchParams.get(key)
          return value === null ? fallback : /^[1-9]\\d*$/.test(value) ? Number(value) : NaN
        }
        const result = billingOverview(db, {
          page: numeric('page', 1),
          limit: numeric('limit', 25),
          search: requestUrl.searchParams.get('search') ?? '',
        })
        if (result.error) throw new ApiError(400, result.error, 'Filtros inválidos.')
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/billing/plans' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        respond(res, 200, {plans:listBillingPlans(db)})
        return
      }
      const planPath = new RegExp('^/api/admin/billing/plans/([a-z][a-z0-9-]{2,23})(?:/(archive))?
      if ((path === '/api/admin/billing/plans' && req.method === 'POST') ||
        (planPath && ((req.method === 'PATCH' && !planPath[2]) ||
          (req.method === 'POST' && planPath[2] === 'archive')))) {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        let result
        if (planPath?.[2] === 'archive') {
          result = Object.keys(body).length === 1 ?
            archiveBillingPlan(db,user,planPath[1],body.expectedVersion,config) :
            {error:'INVALID_PLAN'}
        } else {
          if (planPath && body.code !== undefined && body.code !== planPath[1])
            throw new ApiError(400,'INVALID_PLAN','Código do plano não corresponde à URL.')
          if ((planPath && body.expectedVersion === undefined) ||
            (!planPath && body.expectedVersion !== undefined)) {
            throw new ApiError(400,'INVALID_PLAN','Informe a versão correta do plano.')
          }
          result = saveBillingPlan(db,user,planPath ? {...body,code:planPath[1]} : body,config)
        }
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'PLAN_NOT_FOUND' ? 404 :
            ['PLAN_EXISTS','PLAN_ARCHIVED','PLAN_VERSION_CONFLICT','LAST_PLAN'].includes(result.error) ? 409 : 400
          throw new ApiError(status,result.error,'Não foi possível alterar o catálogo.')
        }
        respond(res,planPath?200:201,result)
        return
      }
      if (path === '/api/admin/billing/recovery/grace' && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = grantRecoveryGrace(db, user, body, config)
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
            ['IDEMPOTENCY_CONFLICT','GATEWAY_MANAGED','GRACE_ALREADY_GRANTED','SUBSCRIPTION_CANCELED','RECOVERY_WINDOW_CLOSED'].includes(result.error) ? 409 : 400
          throw new ApiError(status, result.error, 'Não foi possível prorrogar a licença.')
        }
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/billing/subscriptions' && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = changeSubscription(db, user, body, config)
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN', 'ADMIN_READ_ONLY', 'MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'COMPANY_NOT_FOUND' || result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
            ['IDEMPOTENCY_CONFLICT', 'TRIAL_ALREADY_USED', 'GATEWAY_MANAGED'].includes(result.error) ? 409 : 400
          throw new ApiError(status, result.error, 'Não foi possível alterar a assinatura.')
        }
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/overview' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        respond(res, 200, adminOverview(db))
        return
      }
      if (path === '/api/admin/companies/export.csv' && req.method === 'GET') {
        const user = requireSuperadmin(db, req, config)
        const filters = parseCompanyExportFilters(requestUrl.searchParams)
        if (filters.error) throw new ApiError(400, filters.error, 'Filtros inválidos.')
        audit(db, 'admin.companies_exported', user.id)
        await writeCompaniesCsv(db, res, filters)
        return
      }
      if (path === '/api/admin/companies' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const result = listCompanies(db, requestUrl.searchParams)
        if (result.error) throw new ApiError(400, result.error, 'Filtros inválidos.')
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/companies' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = createCompany(db, user, body, config)
        if (result.error) throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : ['ADMIN_READ_ONLY','FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 : result.error === 'IDEMPOTENCY_CONFLICT' ? 409 : 400, result.error, 'Verifique os dados da empresa ou o plano selecionado.')
        respond(res, result.replayed ? 200 : 201, { company: result.company, replayed: Boolean(result.replayed), ...(result.ownerInvitation ? {ownerInvitation:result.ownerInvitation} : {}), ...(result.initialTrial ? {initialTrial:result.initialTrial} : {}) })
        return
      }
      const activityPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/activity$/i.exec(path)
      if (activityPath && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const result = listCompanyActivity(db, activityPath[1], requestUrl.searchParams)
        if (result.error) {
          const status = result.error === 'COMPANY_NOT_FOUND' ? 404 : 400
          throw new ApiError(status, result.error, 'Não foi possível consultar o histórico.')
        }
        respond(res, 200, result)
        return
      }
      const companyStatusPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})$/i.exec(path)
      if (companyStatusPath && req.method === 'PATCH') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = updateCompanyStatus(db, user, companyStatusPath[1], body, config)
        if (result.error) {
          throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'COMPANY_NOT_FOUND' ? 404 : 400, result.error, 'Não foi possível atualizar a empresa.')
        }
        respond(res, 200, result)
        return
      }
      if (!path.startsWith('/api/auth/')) { respond(res, 404, { code: 'NOT_FOUND' }); return }
      if (req.method !== 'GET' && req.method !== 'POST') { respond(res, 405, { code: 'METHOD_NOT_ALLOWED' }); return }
      if (req.method === 'GET') {
        if (path === '/api/auth/me') {
          const user = currentUser(db, getSessionCookie(req, config))
          if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
          respond(res, 200, { user: presentUser(db, user, config) })
          return
        }
        if (path === '/api/auth/whatsapp/availability') {
          respond(res, 200, { enabled: whatsappEnabled(config) })
          return
        }
        if (path === '/api/auth/whatsapp/status') {
          const user = requireUser(db, req, config)
          respond(res, 200, { enabled: whatsappEnabled(config), phone: user.whatsapp_phone ?? null })
          return
        }
        if (path === '/api/auth/mfa/status') {
          const user = requireUser(db, req, config)
          const remainingRecoveryCodes = db.prepare('SELECT COUNT(*) AS total FROM recovery_codes WHERE user_id = ?').get(user.id).total
          respond(res, 200, { mfaEnabled: Boolean(user.mfa_secret_cipher), remainingRecoveryCodes })
          return
        }
        respond(res, 404, { code: 'NOT_FOUND' })
        return
      }
      // Same-origin JSON only, including login. No wildcard CORS or state-changing GET endpoints.
      if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
      const body = await readJson(req)
      requestCount++
      if (requestCount % 100 === 0) pruneOldData(db)
      switch (path) {
        case '/api/auth/login': await login(db, req, res, config, body); break
        case '/api/auth/whatsapp/login/start': {
          if (Object.keys(body).join(',') !== 'phone') badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const result = await startWhatsappOtp(db, config, req, { phone, purpose: 'login' })
          if (result.error) throw new ApiError(result.error === 'TRY_LATER' ? 429 : 503,
            result.error, 'Não foi possível solicitar o código agora.')
          respond(res, 202, { message: 'Se o número estiver vinculado, um código será enviado.' })
          break
        }
        case '/api/auth/whatsapp/login/verify': {
          if (!Object.keys(body).every(key => ['phone','code','mfaCode'].includes(key)) ||
            !Object.hasOwn(body,'phone') || !Object.hasOwn(body,'code')) badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone || typeof body.code !== 'string' ||
            (body.mfaCode !== undefined && typeof body.mfaCode !== 'string')) badInput()
          const result = finishWhatsappOtp(db, config, req,
            { phone, code: body.code, purpose: 'login', mfaCode: body.mfaCode })
          if (result.error) {
            const status = result.error === 'WHATSAPP_UNAVAILABLE' ? 503 :
              result.error === 'TRY_LATER' ? 429 : result.error === 'MFA_ENROLLMENT_REQUIRED' ? 403 : 401
            throw new ApiError(status, result.error,
              result.error === 'MFA_REQUIRED' ? 'Informe também seu código autenticador.' :
                 result.error === 'MFA_ENROLLMENT_REQUIRED' ? 'Configure o autenticador entrando com sua senha antes de utilizar o WhatsApp.' : 'Código inválido ou expirado.')
          }
          setSessionCookie(res, result.token, config)
          respond(res, 200, { user: presentUser(db, result.user, config) })
          break
        }
        case '/api/auth/whatsapp/link/start': {
          if (!Object.keys(body).every(key => ['phone','password','code'].includes(key)) ||
            !Object.hasOwn(body,'phone') || !Object.hasOwn(body,'password')) badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const user = requireUser(db, req, config)
          await verifyCurrentPassword(db, req, body, user, config)
          const fresh = requireFreshSensitiveUser(db, req, config, user)
          requireSensitiveFactor(db, req, fresh, body.code, config)
          const result = await startWhatsappOtp(db, config, req, { phone,
            purpose: 'link', userId: user.id, sessionToken: getSessionCookie(req, config),
            revalidate: () => {
              try { requireFreshSensitiveUser(db, req, config, user); return true }
              catch { return false }
            } })
          if (result.error) throw new ApiError(
            result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'TRY_LATER' ? 429 :
            result.error === 'WHATSAPP_PHONE_IN_USE' ? 409 : result.error === 'MFA_ENROLLMENT_REQUIRED' ? 403 : 503,
            result.error, 'Não foi possível vincular esse WhatsApp.')
          respond(res, 202, { message: 'Código solicitado. Confira seu WhatsApp.' })
          break
        }
        case '/api/auth/whatsapp/link/verify': {
          if (Object.keys(body).sort().join(',') !== 'code,phone' ||
            typeof body.code !== 'string') badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const user = requireUser(db, req, config)
          const result = finishWhatsappOtp(db, config, req, { phone, code: body.code, purpose: 'link',
            userId: user.id, sessionToken: getSessionCookie(req, config),
            revalidate: () => { try { requireUser(db, req, config); return true } catch { return false } } })
          if (result.error) throw new ApiError(
            result.error === 'WHATSAPP_UNAVAILABLE' ? 503 : result.error === 'TRY_LATER' ? 429 :
            result.error === 'WHATSAPP_PHONE_IN_USE' ? 409 : result.error === 'UNAUTHENTICATED' ? 401 : 400,
            result.error, 'Código inválido, expirado ou indisponível.')
          setSessionCookie(res, result.token, config)
          respond(res, 200, { phone, message: 'WhatsApp vinculado com segurança.' })
          break
        }
        case '/api/auth/whatsapp/unlink': {
          if (!Object.keys(body).every(key => ['password','code'].includes(key)) ||
            typeof body.password !== 'string') badInput()
          const user = requireUser(db, req, config)
          await verifyCurrentPassword(db, req, body, user, config)
          const fresh = requireFreshSensitiveUser(db, req, config, user)
          requireSensitiveFactor(db, req, fresh, body.code, config)
          const result = unlinkWhatsapp(db, user,
            () => { try { requireFreshSensitiveUser(db, req, config, user); return true } catch { return false } })
          if (result.error) throw new ApiError(401, result.error, 'Sua sessão expirou.')
          setSessionCookie(res, result.token, config)
          respond(res, 200, { phone: null })
          break
        }
        case '/api/auth/logout': {
          const token = getSessionCookie(req, config)
          if (token) deleteSession(db, token)
          clearSessionCookie(res, config)
          respond(res, 204)
          break
        }
        case '/api/auth/logout-all': await logoutAll(db, req, res, config, body); break
        case '/api/auth/change-password': await changePassword(db, req, res, config, body); break
        case '/api/auth/mfa/start': await startMfa(db, req, res, config, body); break
        case '/api/auth/mfa/confirm': confirmMfa(db, req, res, config, body); break
        case '/api/auth/mfa/disable': await disableMfa(db, req, res, config, body); break
        case '/api/auth/mfa/recovery/rotate': await rotateRecoveryCodes(db, req, res, config, body); break
        default: respond(res, 404, { code: 'NOT_FOUND' })
      }
    } catch (error) {
      if (error instanceof ApiError) { respond(res, error.status, { code: error.code, message: error.message }); return }
      if (error?.code === 'ABORT_ERR' || error?.code === 'ECONNRESET') return
      console.error('Unexpected authentication server error:', error instanceof Error ? error.name : 'Unknown error')
      respond(res, 500, { code: 'INTERNAL_ERROR', message: 'Erro interno. Tente novamente.' })
    }
  })
  // Fail closed on stalled or oversized HTTP sessions before they occupy resources.
  // No response body or credential is logged when these limits trigger.
  server.headersTimeout = 15_000
  server.requestTimeout = 30_000
  server.timeout = 30_000
  server.keepAliveTimeout = 5_000
  server.maxHeadersCount = 64
  server.maxRequestsPerSocket = 1_000
  server.on('close', () => { if (outboxTimer) clearInterval(outboxTimer); clearInterval(billingTimer) })
  return server
}
).exec(path)
      if ((path === '/api/admin/billing/plans' && req.method === 'POST') ||
        (planPath && ((req.method === 'PATCH' && !planPath[2]) ||
          (req.method === 'POST' && planPath[2] === 'archive')))) {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        let result
        if (planPath?.[2] === 'archive') {
          result = Object.keys(body).length === 1 ?
            archiveBillingPlan(db,user,planPath[1],body.expectedVersion,config) :
            {error:'INVALID_PLAN'}
        } else {
          if (planPath && body.code !== undefined && body.code !== planPath[1])
            throw new ApiError(400,'INVALID_PLAN','Código do plano não corresponde à URL.')
          if ((planPath && body.expectedVersion === undefined) ||
            (!planPath && body.expectedVersion !== undefined)) {
            throw new ApiError(400,'INVALID_PLAN','Informe a versão correta do plano.')
          }
          result = saveBillingPlan(db,user,planPath ? {...body,code:planPath[1]} : body,config)
        }
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'PLAN_NOT_FOUND' ? 404 :
            ['PLAN_EXISTS','PLAN_ARCHIVED','PLAN_VERSION_CONFLICT','LAST_PLAN'].includes(result.error) ? 409 : 400
          throw new ApiError(status,result.error,'Não foi possível alterar o catálogo.')
        }
        respond(res,planPath?200:201,result)
        return
      }
      if (path === '/api/admin/billing/recovery/grace' && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = grantRecoveryGrace(db, user, body, config)
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
            ['IDEMPOTENCY_CONFLICT','GATEWAY_MANAGED','GRACE_ALREADY_GRANTED','SUBSCRIPTION_CANCELED','RECOVERY_WINDOW_CLOSED'].includes(result.error) ? 409 : 400
          throw new ApiError(status, result.error, 'Não foi possível prorrogar a licença.')
        }
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/billing/subscriptions' && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = changeSubscription(db, user, body, config)
        if (result.error) {
          const status = result.error === 'UNAUTHENTICATED' ? 401 :
            ['FORBIDDEN', 'ADMIN_READ_ONLY', 'MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
            result.error === 'COMPANY_NOT_FOUND' || result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
            ['IDEMPOTENCY_CONFLICT', 'TRIAL_ALREADY_USED', 'GATEWAY_MANAGED'].includes(result.error) ? 409 : 400
          throw new ApiError(status, result.error, 'Não foi possível alterar a assinatura.')
        }
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/overview' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        respond(res, 200, adminOverview(db))
        return
      }
      if (path === '/api/admin/companies/export.csv' && req.method === 'GET') {
        const user = requireSuperadmin(db, req, config)
        const filters = parseCompanyExportFilters(requestUrl.searchParams)
        if (filters.error) throw new ApiError(400, filters.error, 'Filtros inválidos.')
        audit(db, 'admin.companies_exported', user.id)
        await writeCompaniesCsv(db, res, filters)
        return
      }
      if (path === '/api/admin/companies' && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const result = listCompanies(db, requestUrl.searchParams)
        if (result.error) throw new ApiError(400, result.error, 'Filtros inválidos.')
        respond(res, 200, result)
        return
      }
      if (path === '/api/admin/companies' && req.method === 'POST') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = createCompany(db, user, body, config)
        if (result.error) throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'IDEMPOTENCY_CONFLICT' ? 409 : 400, result.error, 'Verifique os dados da empresa.')
        respond(res, result.replayed ? 200 : 201, { company: result.company, replayed: Boolean(result.replayed), ...(result.ownerInvitation ? {ownerInvitation:result.ownerInvitation} : {}) })
        return
      }
      const activityPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/activity$/i.exec(path)
      if (activityPath && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const result = listCompanyActivity(db, activityPath[1], requestUrl.searchParams)
        if (result.error) {
          const status = result.error === 'COMPANY_NOT_FOUND' ? 404 : 400
          throw new ApiError(status, result.error, 'Não foi possível consultar o histórico.')
        }
        respond(res, 200, result)
        return
      }
      const companyStatusPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})$/i.exec(path)
      if (companyStatusPath && req.method === 'PATCH') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config, 'write')
        const body = await readJson(req)
        const result = updateCompanyStatus(db, user, companyStatusPath[1], body, config)
        if (result.error) {
          throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'COMPANY_NOT_FOUND' ? 404 : 400, result.error, 'Não foi possível atualizar a empresa.')
        }
        respond(res, 200, result)
        return
      }
      if (!path.startsWith('/api/auth/')) { respond(res, 404, { code: 'NOT_FOUND' }); return }
      if (req.method !== 'GET' && req.method !== 'POST') { respond(res, 405, { code: 'METHOD_NOT_ALLOWED' }); return }
      if (req.method === 'GET') {
        if (path === '/api/auth/me') {
          const user = currentUser(db, getSessionCookie(req, config))
          if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
          respond(res, 200, { user: presentUser(db, user, config) })
          return
        }
        if (path === '/api/auth/whatsapp/availability') {
          respond(res, 200, { enabled: whatsappEnabled(config) })
          return
        }
        if (path === '/api/auth/whatsapp/status') {
          const user = requireUser(db, req, config)
          respond(res, 200, { enabled: whatsappEnabled(config), phone: user.whatsapp_phone ?? null })
          return
        }
        if (path === '/api/auth/mfa/status') {
          const user = requireUser(db, req, config)
          const remainingRecoveryCodes = db.prepare('SELECT COUNT(*) AS total FROM recovery_codes WHERE user_id = ?').get(user.id).total
          respond(res, 200, { mfaEnabled: Boolean(user.mfa_secret_cipher), remainingRecoveryCodes })
          return
        }
        respond(res, 404, { code: 'NOT_FOUND' })
        return
      }
      // Same-origin JSON only, including login. No wildcard CORS or state-changing GET endpoints.
      if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
      const body = await readJson(req)
      requestCount++
      if (requestCount % 100 === 0) pruneOldData(db)
      switch (path) {
        case '/api/auth/login': await login(db, req, res, config, body); break
        case '/api/auth/whatsapp/login/start': {
          if (Object.keys(body).join(',') !== 'phone') badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const result = await startWhatsappOtp(db, config, req, { phone, purpose: 'login' })
          if (result.error) throw new ApiError(result.error === 'TRY_LATER' ? 429 : 503,
            result.error, 'Não foi possível solicitar o código agora.')
          respond(res, 202, { message: 'Se o número estiver vinculado, um código será enviado.' })
          break
        }
        case '/api/auth/whatsapp/login/verify': {
          if (!Object.keys(body).every(key => ['phone','code','mfaCode'].includes(key)) ||
            !Object.hasOwn(body,'phone') || !Object.hasOwn(body,'code')) badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone || typeof body.code !== 'string' ||
            (body.mfaCode !== undefined && typeof body.mfaCode !== 'string')) badInput()
          const result = finishWhatsappOtp(db, config, req,
            { phone, code: body.code, purpose: 'login', mfaCode: body.mfaCode })
          if (result.error) {
            const status = result.error === 'WHATSAPP_UNAVAILABLE' ? 503 :
              result.error === 'TRY_LATER' ? 429 : result.error === 'MFA_ENROLLMENT_REQUIRED' ? 403 : 401
            throw new ApiError(status, result.error,
              result.error === 'MFA_REQUIRED' ? 'Informe também seu código autenticador.' :
                 result.error === 'MFA_ENROLLMENT_REQUIRED' ? 'Configure o autenticador entrando com sua senha antes de utilizar o WhatsApp.' : 'Código inválido ou expirado.')
          }
          setSessionCookie(res, result.token, config)
          respond(res, 200, { user: presentUser(db, result.user, config) })
          break
        }
        case '/api/auth/whatsapp/link/start': {
          if (!Object.keys(body).every(key => ['phone','password','code'].includes(key)) ||
            !Object.hasOwn(body,'phone') || !Object.hasOwn(body,'password')) badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const user = requireUser(db, req, config)
          await verifyCurrentPassword(db, req, body, user, config)
          const fresh = requireFreshSensitiveUser(db, req, config, user)
          requireSensitiveFactor(db, req, fresh, body.code, config)
          const result = await startWhatsappOtp(db, config, req, { phone,
            purpose: 'link', userId: user.id, sessionToken: getSessionCookie(req, config),
            revalidate: () => {
              try { requireFreshSensitiveUser(db, req, config, user); return true }
              catch { return false }
            } })
          if (result.error) throw new ApiError(
            result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'TRY_LATER' ? 429 :
            result.error === 'WHATSAPP_PHONE_IN_USE' ? 409 : result.error === 'MFA_ENROLLMENT_REQUIRED' ? 403 : 503,
            result.error, 'Não foi possível vincular esse WhatsApp.')
          respond(res, 202, { message: 'Código solicitado. Confira seu WhatsApp.' })
          break
        }
        case '/api/auth/whatsapp/link/verify': {
          if (Object.keys(body).sort().join(',') !== 'code,phone' ||
            typeof body.code !== 'string') badInput()
          const phone = normalizeWhatsappPhone(body.phone)
          if (!phone) badInput()
          const user = requireUser(db, req, config)
          const result = finishWhatsappOtp(db, config, req, { phone, code: body.code, purpose: 'link',
            userId: user.id, sessionToken: getSessionCookie(req, config),
            revalidate: () => { try { requireUser(db, req, config); return true } catch { return false } } })
          if (result.error) throw new ApiError(
            result.error === 'WHATSAPP_UNAVAILABLE' ? 503 : result.error === 'TRY_LATER' ? 429 :
            result.error === 'WHATSAPP_PHONE_IN_USE' ? 409 : result.error === 'UNAUTHENTICATED' ? 401 : 400,
            result.error, 'Código inválido, expirado ou indisponível.')
          setSessionCookie(res, result.token, config)
          respond(res, 200, { phone, message: 'WhatsApp vinculado com segurança.' })
          break
        }
        case '/api/auth/whatsapp/unlink': {
          if (!Object.keys(body).every(key => ['password','code'].includes(key)) ||
            typeof body.password !== 'string') badInput()
          const user = requireUser(db, req, config)
          await verifyCurrentPassword(db, req, body, user, config)
          const fresh = requireFreshSensitiveUser(db, req, config, user)
          requireSensitiveFactor(db, req, fresh, body.code, config)
          const result = unlinkWhatsapp(db, user,
            () => { try { requireFreshSensitiveUser(db, req, config, user); return true } catch { return false } })
          if (result.error) throw new ApiError(401, result.error, 'Sua sessão expirou.')
          setSessionCookie(res, result.token, config)
          respond(res, 200, { phone: null })
          break
        }
        case '/api/auth/logout': {
          const token = getSessionCookie(req, config)
          if (token) deleteSession(db, token)
          clearSessionCookie(res, config)
          respond(res, 204)
          break
        }
        case '/api/auth/logout-all': await logoutAll(db, req, res, config, body); break
        case '/api/auth/change-password': await changePassword(db, req, res, config, body); break
        case '/api/auth/mfa/start': await startMfa(db, req, res, config, body); break
        case '/api/auth/mfa/confirm': confirmMfa(db, req, res, config, body); break
        case '/api/auth/mfa/disable': await disableMfa(db, req, res, config, body); break
        case '/api/auth/mfa/recovery/rotate': await rotateRecoveryCodes(db, req, res, config, body); break
        default: respond(res, 404, { code: 'NOT_FOUND' })
      }
    } catch (error) {
      if (error instanceof ApiError) { respond(res, error.status, { code: error.code, message: error.message }); return }
      if (error?.code === 'ABORT_ERR' || error?.code === 'ECONNRESET') return
      console.error('Unexpected authentication server error:', error instanceof Error ? error.name : 'Unknown error')
      respond(res, 500, { code: 'INTERNAL_ERROR', message: 'Erro interno. Tente novamente.' })
    }
  })
  // Fail closed on stalled or oversized HTTP sessions before they occupy resources.
  // No response body or credential is logged when these limits trigger.
  server.headersTimeout = 15_000
  server.requestTimeout = 30_000
  server.timeout = 30_000
  server.keepAliveTimeout = 5_000
  server.maxHeadersCount = 64
  server.maxRequestsPerSocket = 1_000
  server.on('close', () => { if (outboxTimer) clearInterval(outboxTimer); clearInterval(billingTimer) })
  return server
}
