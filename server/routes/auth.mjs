import { hashPassword, validatePassword, verifyPassword, withPasswordSlot } from '../password.mjs'
import {
  createRecoveryCodes,
  createTotpSecret,
  encryptSecret,
  decryptSecret,
  matchingTotpStep,
  recoveryCodeHash,
  totpUrl,
} from '../mfa.mjs'
import {
  actionBuckets,
  audit,
  auditContext,
  consumeFactor,
  createSession,
  currentUser,
  deleteSession,
  isLoginBlocked,
  loginBuckets,
  normalizeEmail,
  publicUser,
  recordFailure,
  requestIp,
  resetAccountLimit,
  resetActionUserLimit,
  revokeAllSessions,
} from '../store.mjs'
import { inTransaction } from '../db.mjs'
import {
  normalizeWhatsappPhone,
  whatsappEnabled,
  startWhatsappOtp,
  finishWhatsappOtp,
  unlinkWhatsapp,
} from '../whatsapp.mjs'
import { invalidateOwnerPlatformInvitations } from '../platform-invitations.mjs'
import {
  ApiError,
  respond,
  setSessionCookie,
  clearSessionCookie,
  getSessionCookie,
  readJson,
  requireSameOrigin,
} from '../http.mjs'
import {
  requireUser,
  presentUser,
  requireFreshSensitiveUser,
  failCredentials,
  badInput,
  verifyCurrentPassword,
  requireSensitiveFactor,
} from '../http-session.mjs'

const DUMMY_PASSWORD_HASH = 'scrypt$v1$4707d8065d23fc6a27a316931e40e8e8$a9884adecf1024a46e9efeb990fc8b2900eaacd4bf6a26fdae1bc2a609ebb9281a3f8786c9c6450ac943528cf09927d20e4bdb27f09bb4ffc67aaaf9c0ebe87e'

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
    audit(db, 'auth.login_failed', user?.id ?? null, auditContext(req, config))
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
    audit(db, 'auth.mfa_failed', fresh.id, auditContext(req, config))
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
    audit(db, 'auth.login_success', latest.id, auditContext(req, config))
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
    audit(db, 'auth.password_changed', user.id, auditContext(req, config))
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
    audit(db, 'auth.mfa_enrollment_started', user.id, auditContext(req, config))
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
    audit(db, 'auth.mfa_enrollment_failed', user.id, auditContext(req, config))
    if (isLoginBlocked(db, buckets)) {
      db.prepare('UPDATE users SET mfa_pending_cipher = NULL, mfa_pending_until = NULL WHERE id = ?').run(user.id)
      audit(db, 'auth.mfa_enrollment_blocked', user.id, auditContext(req, config))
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
    audit(db, 'auth.mfa_enabled', user.id, auditContext(req, config))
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
    audit(db, 'auth.mfa_disabled', user.id, auditContext(req, config))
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
    audit(db, 'auth.mfa_recovery_rotated', user.id, auditContext(req, config))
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
    audit(db, 'auth.sessions_revoked', user.id, auditContext(req, config))
  })
  clearSessionCookie(res, config)
  respond(res, 204)
}

export async function handleAuthRoutes({ req, res, config, db, path }) {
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
  requireSameOrigin(req, config)
  const body = await readJson(req)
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
}
