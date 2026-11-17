import { createServer } from 'node:http'
import { hashPassword, validatePassword, verifyPassword, withPasswordSlot } from './password.mjs'
import { createRecoveryCodes, createTotpSecret, encryptSecret, decryptSecret, matchingTotpStep, recoveryCodeHash, totpUrl } from './mfa.mjs'
import {
  actionBuckets, audit, consumeFactor, createSession, currentUser, deleteSession, isLoginBlocked,
  loginBuckets, normalizeEmail, publicUser, recordFailure, requestIp,
  resetAccountLimit, resetActionUserLimit, revokeAllSessions, pruneOldData,
} from './store.mjs'
import { inTransaction } from './db.mjs'
import { adminOverview, createCompany, listCompanies, updateCompanyStatus } from './admin.mjs'
import { parseCompanyExportFilters, writeCompaniesCsv } from './integrations.mjs'
import { tenantContext, listAccessibleCompanies, readTenantSettings, updateTenantSettings, adminTenantSummary } from './tenancy.mjs'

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
  return user
}

function requireSuperadmin(db, req, config) {
  const user = requireUser(db, req, config)
  if (user.role !== 'superadmin') throw new ApiError(403, 'FORBIDDEN', 'Acesso reservado ao Superadmin.')
  return user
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

function returnNewSession(db, user, res, config) {
  const token = createSession(db, user.id)
  setSessionCookie(res, token, config)
  return { user: publicUser(user) }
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
  if (user.mfa_secret_cipher && typeof body.code !== 'string') {
    respond(res, 401, { code: 'MFA_REQUIRED', mfaRequired: true, message: 'Digite o código do autenticador.' })
    return
  }
  if (user.mfa_secret_cipher && !consumeFactor(db, user, body.code, config)) {
    recordFailure(db, buckets)
    audit(db, 'auth.mfa_failed', user.id)
    failCredentials()
  }
  resetAccountLimit(db, email, config)
  const response = returnNewSession(db, user, res, config)
  audit(db, 'auth.login_success', user.id)
  respond(res, 200, response)
}

async function changePassword(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  await verifyCurrentPassword(db, req, body, user, config)
  requireSensitiveFactor(db, req, user, body.code, config)
  try { validatePassword(body.newPassword) }
  catch { throw new ApiError(400, 'INVALID_PASSWORD', 'A nova senha precisa ter entre 12 e 128 caracteres.') }
  if (body.password === body.newPassword) throw new ApiError(400, 'PASSWORD_REUSE', 'Escolha uma senha diferente da atual.')
  const newHash = await hashPassword(body.newPassword)
  inTransaction(db, () => {
    db.prepare('UPDATE users SET password_hash = ?, password_changed_at = ? WHERE id = ?').run(newHash, Date.now(), user.id)
    revokeAllSessions(db, user.id)
    audit(db, 'auth.password_changed', user.id)
  })
  clearSessionCookie(res, config)
  respond(res, 204)
}

async function startMfa(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (user.mfa_secret_cipher) throw new ApiError(409, 'MFA_ALREADY_ENABLED', 'O autenticador já está ativado.')
  await verifyCurrentPassword(db, req, body, user, config)
  const secret = createTotpSecret()
  const expiresAt = Date.now() + 10 * 60 * 1000
  db.prepare('UPDATE users SET mfa_pending_cipher = ?, mfa_pending_until = ? WHERE id = ?')
    .run(encryptSecret(secret, config.encryptionKey), expiresAt, user.id)
  audit(db, 'auth.mfa_enrollment_started', user.id)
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
    db.prepare(`UPDATE users SET mfa_secret_cipher = mfa_pending_cipher, mfa_pending_cipher = NULL,
      mfa_pending_until = NULL, mfa_last_step = ? WHERE id = ?`).run(step, user.id)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    const insert = db.prepare('INSERT INTO recovery_codes(user_id, code_hash) VALUES (?, ?)')
    for (const code of codes) insert.run(user.id, recoveryCodeHash(code, config.encryptionKey))
    revokeAllSessions(db, user.id)
    audit(db, 'auth.mfa_enabled', user.id)
    return createSession(db, user.id)
  })
  setSessionCookie(res, session, config)
  respond(res, 200, { recoveryCodes: codes, message: 'Guarde estes códigos em local seguro. Não serão mostrados novamente.' })
}

async function disableMfa(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  if (!user.mfa_secret_cipher) throw new ApiError(400, 'MFA_NOT_ENABLED', 'Autenticador não está ativado.')
  await verifyCurrentPassword(db, req, body, user, config)
  requireSensitiveFactor(db, req, user, body.code, config)
  const token = inTransaction(db, () => {
    db.prepare(`UPDATE users SET mfa_secret_cipher = NULL, mfa_pending_cipher = NULL,
      mfa_pending_until = NULL, mfa_last_step = -1 WHERE id = ?`).run(user.id)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    revokeAllSessions(db, user.id)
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
  requireSensitiveFactor(db, req, user, body.code, config)
  const codes = createRecoveryCodes()
  inTransaction(db, () => {
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
    const insert = db.prepare('INSERT INTO recovery_codes(user_id, code_hash) VALUES (?, ?)')
    for (const code of codes) insert.run(user.id, recoveryCodeHash(code, config.encryptionKey))
    audit(db, 'auth.mfa_recovery_rotated', user.id)
  })
  respond(res, 200, { recoveryCodes: codes })
}

async function logoutAll(db, req, res, config, body) {
  const user = requireUser(db, req, config)
  await verifyCurrentPassword(db, req, body, user, config)
  requireSensitiveFactor(db, req, user, body.code, config)
  revokeAllSessions(db, user.id)
  audit(db, 'auth.sessions_revoked', user.id)
  clearSessionCookie(res, config)
  respond(res, 204)
}

export function createApiServer({ config, db }) {
  let requestCount = 0
  return createServer(async (req, res) => {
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
      const tenantSettingsPath = /^\\/api\\/tenants\\/([a-f0-9-]{36})\\/settings$/i.exec(path)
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
            const status = code === 'TENANT_READ_ONLY' ? 403 : code === 'TENANT_NOT_FOUND' ||
              code === 'TENANT_SETTINGS_NOT_FOUND' ? 404 : 400
            throw new ApiError(status, code, 'Não foi possível atualizar as configurações.')
          }
          respond(res, 200, result)
        }
        return
      }
      const adminIsolationPath = /^\\/api\\/admin\\/companies\\/([a-f0-9-]{36})\\/isolation$/i.exec(path)
      if (adminIsolationPath && req.method === 'GET') {
        requireSuperadmin(db, req, config)
        const details = adminTenantSummary(db, adminIsolationPath[1])
        if (!details) throw new ApiError(404, 'COMPANY_NOT_FOUND', 'Empresa não encontrada.')
        respond(res, 200, { isolation: details })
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
        const user = requireSuperadmin(db, req, config)
        const body = await readJson(req)
        const result = createCompany(db, user, body)
        if (result.error) throw new ApiError(result.error === 'IDEMPOTENCY_CONFLICT' ? 409 : 400, result.error, 'Verifique os dados da empresa.')
        respond(res, result.replayed ? 200 : 201, { company: result.company })
        return
      }
      const companyStatusPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})$/i.exec(path)
      if (companyStatusPath && req.method === 'PATCH') {
        if (req.headers.origin !== config.origin) throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
        const user = requireSuperadmin(db, req, config)
        const body = await readJson(req)
        const result = updateCompanyStatus(db, user, companyStatusPath[1], body)
        if (result.error) {
          throw new ApiError(result.error === 'COMPANY_NOT_FOUND' ? 404 : 400, result.error, 'Não foi possível atualizar a empresa.')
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
          respond(res, 200, { user })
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
}
