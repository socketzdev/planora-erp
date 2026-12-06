import { verifyPassword, withPasswordSlot } from './password.mjs'
import {
  actionBuckets,
  audit,
  auditContext,
  consumeFactor,
  currentUser,
  isLoginBlocked,
  publicUser,
  recordFailure,
  resetActionUserLimit,
} from './store.mjs'
import { ApiError, getSessionCookie } from './http.mjs'

export function requireUser(db, req, config) {
  const current = currentUser(db, getSessionCookie(req, config))
  if (!current) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(current.id)
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
  // Internal-only credential, never serialized in API responses.
  return { ...user, sessionToken: getSessionCookie(req, config) }
}

export function requireSuperadmin(db, req, config, capability = 'read') {
  const user = requireUser(db, req, config)
  if (user.role !== 'superadmin') throw new ApiError(403, 'FORBIDDEN', 'Acesso reservado ao Superadmin.')
  if (config.mode === 'production' && !user.mfa_secret_cipher)
    throw new ApiError(403, 'MFA_ENROLLMENT_REQUIRED', 'Configure o autenticador antes de acessar o Superadmin.')
  if (capability === 'write' && user.platform_role === 'viewer')
    throw new ApiError(403, 'ADMIN_READ_ONLY', 'Seu cargo permite apenas consultas.')
  return user
}

export function presentUser(db, user, config) {
  const original = publicUser(user)
  const platformRole = original.role === 'superadmin' ? db.prepare('SELECT platform_role FROM users WHERE id=? AND active=1 AND role=\'superadmin\'').get(original.id)?.platform_role : null
  const mfaMandatory = config.mode === 'production' && original.role === 'superadmin'
  return { ...original, platformRole,
    mfaMandatory, mustEnrollMfa: mfaMandatory && !original.mfaEnabled }
}

// Password verification is asynchronous. Sessions and credentials may be revoked
// while scrypt runs, so every sensitive action must recheck the persisted state.
export function requireFreshSensitiveUser(db, req, config, snapshot) {
  const latest = requireUser(db, req, config)
  if (latest.id !== snapshot.id ||
    latest.password_hash !== snapshot.password_hash ||
    latest.mfa_secret_cipher !== snapshot.mfa_secret_cipher ||
    latest.role !== snapshot.role || latest.platform_role !== snapshot.platform_role) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'A segurança da conta mudou. Entre novamente.')
  }
  return latest
}

export function failCredentials() { throw new ApiError(401, 'INVALID_CREDENTIALS', 'E-mail, senha ou código inválido.') }
export function badInput() { throw new ApiError(400, 'INVALID_INPUT', 'Verifique os campos enviados.') }

export async function verifyCurrentPassword(db, req, body, user, config) {
  if (typeof body.password !== 'string' || body.password.length > 1024) badInput()
  const buckets = actionBuckets(user, req, config, 'password')
  if (isLoginBlocked(db, buckets)) {
    throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Tente novamente mais tarde.')
  }
  const result = await withPasswordSlot(() => verifyPassword(body.password, user.password_hash))
  if (result.busy) throw new ApiError(429, 'TRY_LATER', 'Muitas solicitações. Tente novamente.')
  if (!result.value) {
    recordFailure(db, buckets)
    audit(db, 'auth.sensitive_password_failed', user.id, auditContext(req, config))
    failCredentials()
  }
  resetActionUserLimit(db, user, config, 'password')
}

export function requireSensitiveFactor(db, req, user, code, config) {
  if (!user.mfa_secret_cipher) return
  const buckets = actionBuckets(user, req, config, 'factor')
  if (isLoginBlocked(db, buckets)) {
    throw new ApiError(429, 'TRY_LATER', 'Muitas tentativas. Tente novamente mais tarde.')
  }
  if (!consumeFactor(db, user, code, config)) {
    recordFailure(db, buckets)
    audit(db, 'auth.sensitive_factor_failed', user.id, auditContext(req, config))
    failCredentials()
  }
  resetActionUserLimit(db, user, config, 'factor')
}
