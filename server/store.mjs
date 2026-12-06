import { createHmac, createHash, randomBytes, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { inTransaction } from './db.mjs'
import { notifySecurityAudit, pruneNotifications } from './notifications.mjs'
import { matchingTotpStep, recoveryCodeHash, decryptSecret, deriveSubkey } from './mfa.mjs'

const SESSION_IDLE_MS = 60 * 60 * 1000
const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000
const LIMIT_WINDOW_MS = 15 * 60 * 1000

export function normalizeEmail(email) {
  if (typeof email !== 'string') return null
  const value = email.trim().toLowerCase()
  // Invisible C0/C1 control characters are not valid address characters and
  // would otherwise poison account identity, audit logs and invitation matches.
  if (/[\x00-\x1f\x7f-\x9f]/.test(value)) return null
  if (value.length < 3 || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null
  return value
}

/** Ensure administrative audit ordering survives multiple writes in one millisecond. 
 * Call while holding the caller's SQLite write transaction. */
export function nextAdminAuditStamp(db, now = Date.now()) {
  const last=db.prepare('SELECT MAX(created_at) AS stamp FROM admin_audit').get().stamp ?? 0
  return Math.max(now,last+1)
}

export function audit(db, event, userId = null, context = null) {
  const id = randomUUID(), now = Date.now()
  const ip = context?.ip ?? null
  const userAgent = context?.userAgent ?? null
  const details = context?.details === undefined ? null :
    (typeof context.details === 'string' ? context.details : JSON.stringify(context.details))
  const prevHash = db.prepare('SELECT entry_hash FROM auth_audit ORDER BY rowid DESC LIMIT 1').get()?.entry_hash ?? null
  const entryHash = computeAuthAuditEntryHash({ id, userId, event, createdAt: now, ip, userAgent, details, prevHash })
  db.prepare('INSERT INTO auth_audit (id, user_id, event, created_at, ip_address, user_agent, details_json, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, userId, event, now, ip, userAgent, details, prevHash, entryHash)
  notifySecurityAudit(db, id, event, userId, now)
  return id
}

// Canonical hash-chain input. Field order and separators are part of the
// format: changing them invalidates every stored entry_hash.
export function computeAuthAuditEntryHash({ id, userId, event, createdAt, ip, userAgent, details, prevHash }) {
  return createHash('sha256').update([
    prevHash ?? '', id, userId ?? '', event, String(createdAt),
    ip ?? '', userAgent ?? '', details ?? '',
  ].join('|')).digest('hex')
}

// Verify the auth_audit hash chain in insertion (rowid) order.
// Rows written before v25 have no hashes and act as anchors: the chain
// restarts after them. Returns { ok, checked, anchors, errors } where each
// error names the row id and the failure (tampered fields, broken link, or
// a missing row detected only as a link mismatch).
export function verifyAuthAuditChain(db) {
  const rows = db.prepare('SELECT rowid AS rowid, id, user_id, event, created_at, ip_address, user_agent, details_json, prev_hash, entry_hash FROM auth_audit ORDER BY rowid').all()
  const errors = []
  let checked = 0, anchors = 0, expectedPrev = null
  for (const row of rows) {
    if (row.entry_hash === null) {
      anchors++
      expectedPrev = null
      continue
    }
    checked++
    if (row.prev_hash !== expectedPrev) {
      errors.push({ id: row.id, error: 'BROKEN_LINK', detail: 'prev_hash does not match the previous entry (a row may have been deleted or reordered)' })
    }
    const recomputed = computeAuthAuditEntryHash({
      id: row.id, userId: row.user_id, event: row.event, createdAt: row.created_at,
      ip: row.ip_address, userAgent: row.user_agent, details: row.details_json, prevHash: row.prev_hash,
    })
    if (recomputed !== row.entry_hash) {
      errors.push({ id: row.id, error: 'TAMPERED', detail: 'entry_hash does not match the stored fields' })
    }
    expectedPrev = row.entry_hash
  }
  return { ok: errors.length === 0, checked, anchors, errors }
}

// Request attribution for audit events: client IP (proxy-aware) and
// user-agent. Never include credentials, tokens or request bodies.
export function auditContext(req, config, details = undefined) {
  return {
    ip: requestIp(req, config),
    userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 512) : null,
    details,
  }
}

// Resolve the authenticated user for rate-limit keying without touching
// last_seen_at. Returns the user id, or null for anonymous/invalid sessions.
export function sessionUserId(db, token, now = Date.now()) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const row = db.prepare(
    'SELECT s.user_id FROM sessions s JOIN users u ON u.id = s.user_id ' +
    'WHERE s.token_hash = ? AND s.idle_until > ? AND s.expires_at > ? AND u.active = 1'
  ).get(createHash('sha256').update(token).digest('hex'), now, now)
  return row?.user_id ?? null
}

function digestToken(token) { return createHash('sha256').update(token).digest('hex') }

export function createSession(db, userId, now = Date.now()) {
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions(token_hash, user_id, created_at, last_seen_at, idle_until, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(digestToken(token), userId, now, now, now + SESSION_IDLE_MS, now + SESSION_ABSOLUTE_MS)
  return token
}

export function deleteSession(db, token) {
  if (!token || typeof token !== 'string' || token.length > 128) return
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digestToken(token))
}

export function currentUser(db, token, now = Date.now()) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const hash = digestToken(token)
  const row = db.prepare(`SELECT u.id, u.email, u.role, u.active, u.mfa_secret_cipher, s.last_seen_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.idle_until > ? AND s.expires_at > ? AND u.active = 1`).get(hash, now, now)
  if (!row) return null
  if (now - row.last_seen_at > 60 * 1000) {
    db.prepare('UPDATE sessions SET last_seen_at = ?, idle_until = ? WHERE token_hash = ?')
      .run(now, now + SESSION_IDLE_MS, hash)
  }
  return { id: row.id, email: row.email, role: row.role, mfaEnabled: Boolean(row.mfa_secret_cipher) }
}

// A request-level authorization snapshot must not authorize a later mutation.
// Call while holding the same SQLite write transaction as the operation.
// The caller must revalidate a session while holding the same write lock as
// the privileged mutation. An HTTP request may outlive logout-all while its
// JSON body is still in flight.
export function sessionIsActive(db, token, userId, now = Date.now()) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      typeof userId !== 'string') return false
  return Boolean(db.prepare(
    'SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id ' +
    'WHERE s.token_hash=? AND s.user_id=? AND s.idle_until>? AND s.expires_at>? AND u.active=1'
  ).get(digestToken(token), userId, now, now))
}

export function platformWriteAllowed(db, userId, requireMfa = false, sessionToken = undefined) {
  if (sessionToken !== undefined && !sessionIsActive(db, sessionToken, userId)) return false
  if (typeof userId !== 'string') return false
  return Boolean(db.prepare("SELECT 1 FROM users WHERE id=? AND active=1 AND role='superadmin' AND platform_role IN ('owner','admin') AND (?=0 OR mfa_secret_cipher IS NOT NULL)")
    .get(userId, requireMfa ? 1 : 0))
}

export function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role ?? 'user', mfaEnabled: Boolean(user.mfa_secret_cipher ?? user.mfaEnabled) }
}

function bucket(key, config) {
  // Rate-limit buckets are HMACs under a purpose-derived subkey, never the
  // raw MFA encryption key (#66 phase 1).
  return createHmac('sha256', deriveSubkey(config.encryptionKey, 'rate-limit')).update(`rate:${key}`).digest('hex')
}

export function requestIp(req, config) {
  const address = req.socket.remoteAddress ?? 'unknown'
  const forwarded = req.headers['x-real-ip']
  if (config.trustedProxyIp && address === config.trustedProxyIp && typeof forwarded === 'string' && isIP(forwarded)) {
    return forwarded
  }
  return address
}

export function loginBuckets(email, ip, config) {
  return [
    { key: bucket(`ip:${ip}`, config), threshold: 20 },
    { key: bucket(`account:${email}`, config), threshold: 8 },
  ]
}

// Independent limits for sensitive actions on an already authenticated session.
export function actionBuckets(user, req, config, purpose) {
  const policies = {
    password: 5,
    factor: 5,
    enrollment: 5,
  }
  const threshold = policies[purpose]
  if (!threshold) throw new Error('Unknown action bucket')
  return [
    { key: bucket('action:' + purpose + ':user:' + user.id, config), threshold },
    { key: bucket('action:' + purpose + ':ip:' + requestIp(req, config), config), threshold: 20 },
  ]
}

export function resetActionUserLimit(db, user, config, purpose) {
  db.prepare('DELETE FROM login_limits WHERE bucket_hash = ?')
    .run(bucket('action:' + purpose + ':user:' + user.id, config))
}

export function isLoginBlocked(db, buckets, now = Date.now()) {
  return buckets.some(({ key }) => {
    const row = db.prepare('SELECT failures, window_start, blocked_until FROM login_limits WHERE bucket_hash = ?').get(key)
    if (!row) return false
    return row.blocked_until > now || (row.window_start + LIMIT_WINDOW_MS > now && row.failures >= buckets.find(b => b.key === key).threshold)
  })
}

export function recordFailure(db, buckets, now = Date.now()) {
  inTransaction(db, () => {
    for (const { key, threshold } of buckets) {
      const row = db.prepare('SELECT failures, window_start FROM login_limits WHERE bucket_hash = ?').get(key)
      const within = row && row.window_start + LIMIT_WINDOW_MS > now
      const failures = (within ? row.failures : 0) + 1
      const start = within ? row.window_start : now
      db.prepare(`INSERT INTO login_limits(bucket_hash, failures, window_start, blocked_until)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(bucket_hash) DO UPDATE SET failures=excluded.failures, window_start=excluded.window_start, blocked_until=excluded.blocked_until`)
        .run(key, failures, start, failures >= threshold ? now + LIMIT_WINDOW_MS : 0)
    }
  })
}

export function resetAccountLimit(db, email, config) {
  db.prepare('DELETE FROM login_limits WHERE bucket_hash = ?').run(bucket(`account:${email}`, config))
}

export function consumeFactor(db, user, code, config, now = Date.now()) {
  if (!user.mfa_secret_cipher || typeof code !== 'string') return false
  if (/^\d{6}$/.test(code)) {
    const secret = decryptSecret(user.mfa_secret_cipher, config.encryptionKey)
    const step = matchingTotpStep(secret, code, now, user.mfa_last_step)
    if (step !== null) {
      const updated = db.prepare('UPDATE users SET mfa_last_step = ? WHERE id = ? AND mfa_last_step < ?').run(step, user.id, step)
      if (updated.changes === 1) return true
    }
  }
  const hash = recoveryCodeHash(code, config.encryptionKey)
  if (!hash) return false
  return db.prepare('DELETE FROM recovery_codes WHERE user_id = ? AND code_hash = ?').run(user.id, hash).changes === 1
}

export function revokeAllSessions(db, userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
}

// Retain expired invitation metadata only for a bounded operational window.
// Tenant audit events stay in tenant_audit and are not altered by this purge.
export function pruneExpiredInvitations(db, now = Date.now()) {
  const cutoff = now - 30 * 24 * 60 * 60 * 1000
  return db.prepare('DELETE FROM company_invitations WHERE expires_at <= ?').run(cutoff).changes
}

export function pruneOldData(db, now = Date.now()) {
  db.prepare('DELETE FROM sessions WHERE idle_until <= ? OR expires_at <= ?').run(now, now)
  db.prepare('DELETE FROM login_limits WHERE window_start < ? AND blocked_until < ?').run(now - LIMIT_WINDOW_MS, now)
  db.prepare('DELETE FROM auth_audit WHERE created_at < ?').run(now - 90 * 24 * 60 * 60 * 1000)
  // Pruning must never silently break the hash chain: the first retained row
  // becomes the new anchor (prev_hash NULL, entry_hash recomputed), so a
  // deleted middle row is still detected by a broken link afterwards.
  const first = db.prepare('SELECT rowid AS rowid, id, user_id, event, created_at, ip_address, user_agent, details_json, prev_hash, entry_hash FROM auth_audit ORDER BY rowid LIMIT 1').get()
  if (first && first.entry_hash !== null && first.prev_hash !== null) {
    const entryHash = computeAuthAuditEntryHash({
      id: first.id, userId: first.user_id, event: first.event, createdAt: first.created_at,
      ip: first.ip_address, userAgent: first.user_agent, details: first.details_json, prevHash: null,
    })
    db.prepare('UPDATE auth_audit SET prev_hash = NULL, entry_hash = ? WHERE rowid = ?').run(entryHash, first.rowid)
  }
  db.prepare('DELETE FROM api_rate_limits WHERE window_start < ?').run(now - 60 * 1000)
  pruneExpiredInvitations(db, now)
  pruneNotifications(db, now)
  // Keep platform invitation metadata for at most 30 days after expiry.
  db.prepare('DELETE FROM platform_admin_invitations WHERE expires_at <= ?')
    .run(now - 30 * 24 * 60 * 60 * 1000)
}
