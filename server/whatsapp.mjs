import { createHmac, createCipheriv, createDecipheriv, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { createSession, audit, requestIp, revokeAllSessions, publicUser, consumeFactor } from './store.mjs'

const WINDOW = 15 * 60 * 1000
const TTL = 5 * 60 * 1000
const MAX_ATTEMPTS = 5
const OUTBOX_LOCK_MS = 20_000

export function normalizeWhatsappPhone(value) {
  if (typeof value !== 'string' || value.length > 40) return null
  const phone = value.replace(/[\s()-]/g, '')
  return /^\+[1-9][0-9]{9,14}$/.test(phone) ? phone : null
}

export function whatsappEnabled(config) {
  return Boolean(config.whatsapp?.enabled)
}

function keyed(config, domain, value) {
  return createHmac('sha256', config.encryptionKey).update('whatsapp:' + domain + ':' + value).digest('hex')
}

function codeHash(config, id, purpose, phone, code, sessionToken = null) {
  // A phone-binding challenge is authorized for the *same authenticated session*
  // that passed password + MFA. Merely possessing an OTP and another web session
  // must not be enough to attach a new login factor to the account.
  return keyed(config, 'otp', [id, purpose, phone, code, purpose === 'link' ? sessionToken : ''].join(':'))
}

function sealOtp(config, code) {
  const key = keyed(config, 'outbox:key', 'v1')
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce)
  const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()])
  return [nonce.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':')
}

function unsealOtp(config, value) {
  if (typeof value !== 'string') throw new Error('Missing encrypted OTP')
  const [iv, tag, payload] = value.split(':')
  const decipher = createDecipheriv('aes-256-gcm',
    Buffer.from(keyed(config, 'outbox:key', 'v1'), 'hex'), Buffer.from(iv, 'hex'))
  decipher.setAuthTag(Buffer.from(tag, 'hex'))
  return Buffer.concat([decipher.update(Buffer.from(payload, 'hex')), decipher.final()]).toString('utf8')
}

function allowAttempt(db, config, kind, phone, ip, now, limits) {
  const entries = [
    { key: keyed(config, kind + ':phone', phone), max: limits[0] },
    { key: keyed(config, kind + ':ip', ip), max: limits[1] },
  ]
  for (const {key,max} of entries) {
    const row = db.prepare('SELECT count,window_start FROM whatsapp_limits WHERE bucket_hash=?').get(key)
    if (row && row.window_start + WINDOW > now && row.count >= max) return false
  }
  for (const {key} of entries) {
    const row = db.prepare('SELECT count,window_start FROM whatsapp_limits WHERE bucket_hash=?').get(key)
    const valid = row && row.window_start + WINDOW > now
    db.prepare('INSERT INTO whatsapp_limits(bucket_hash,count,window_start) VALUES(?,?,?) ON CONFLICT(bucket_hash) DO UPDATE SET count=excluded.count,window_start=excluded.window_start')
      .run(key, valid ? row.count + 1 : 1, valid ? row.window_start : now)
  }
  return true
}

function purge(db, now) {
  db.prepare('DELETE FROM whatsapp_challenges WHERE expires_at < ?').run(now)
  // The platform-admin invitation flow shares this bucket store but enforces
  // a one-hour per-phone window. Retain buckets for the longest consumer window;
  // the 15-minute login limits still reset based on WINDOW above.
  db.prepare('DELETE FROM whatsapp_limits WHERE window_start < ?').run(now - 60 * 60 * 1000)
}

export async function sendViaMeta(config, phone, code) {
  if (config.mode === 'test' && typeof config.whatsapp?.sender === 'function') {
    await config.whatsapp.sender(phone, code)
    return
  }
  const settings = config.whatsapp
  const payload = {
    messaging_product: 'whatsapp',
    to: phone.substring(1),
    type: 'template',
    template: {
      name: settings.templateName,
      language: { code: settings.language },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    },
  }
  const response = await fetch('https://graph.facebook.com/' + settings.version + '/' + settings.phoneNumberId + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + settings.accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Meta rejected the authentication template')
  const result = await response.json()
  if (!result?.messages?.[0]?.id) throw new Error('Meta message was not accepted')
}

// Caller revalidates the authenticated session inside the transaction when linking.
export async function startWhatsappOtp(db, config, req, { phone, purpose, userId = null, sessionToken = null, revalidate = null }) {
  if (purpose === 'link' && (typeof sessionToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)))
    return { error: 'UNAUTHENTICATED' }
  if (!whatsappEnabled(config)) return { error: 'WHATSAPP_UNAVAILABLE' }
  const now = Date.now()
  const ip = requestIp(req, config)
  const issue = inTransaction(db, () => {
    purge(db, now)
    if (!allowAttempt(db, config, 'send', phone, ip, now, [5, 30])) return { error: 'TRY_LATER' }
    const user = purpose === 'login'
      ? db.prepare('SELECT id FROM users WHERE whatsapp_phone=? AND active=1').get(phone)
      : db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(userId)
    if (purpose === 'link') {
      if (!revalidate || !revalidate()) return { error: 'UNAUTHENTICATED' }
      const other = db.prepare('SELECT id FROM users WHERE whatsapp_phone=? AND id<>?').get(phone, userId)
      if (other) return { error: 'WHATSAPP_PHONE_IN_USE' }
    }
    if (!user) return { ok: true }
    if (purpose === 'link' && config.mode === 'production' &&
      db.prepare("SELECT 1 FROM users WHERE id=? AND role='superadmin' AND mfa_secret_cipher IS NULL").get(user.id))
      return { error: 'MFA_ENROLLMENT_REQUIRED' }
    // Repeat requests for the same number reuse the outstanding OTP rather than
    // invalidating it while the provider delivers an earlier message.
    const sessionHash = purpose === 'link' ? keyed(config, 'link:session', sessionToken) : null
    const existing = db.prepare('SELECT phone,expires_at,attempts,link_session_hash FROM whatsapp_challenges WHERE user_id=? AND purpose=?')
      .get(user.id,purpose)
    // A second browser session cannot reuse a link code whose HMAC includes the
    // first browser session. Issue a fresh code specifically for the new session.
    if (existing && existing.phone === phone && existing.expires_at > now &&
      existing.attempts < MAX_ATTEMPTS &&
      (purpose !== 'link' || existing.link_session_hash === sessionHash))
      return { ok: true }
    const id = randomUUID()
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const hash = codeHash(config, id, purpose, phone, code, sessionToken)
    db.prepare('DELETE FROM whatsapp_challenges WHERE user_id=? AND purpose=?').run(user.id, purpose)
    db.prepare('INSERT INTO whatsapp_challenges(id,user_id,purpose,phone,code_hash,expires_at,attempts,link_session_hash) VALUES(?,?,?,?,?,?,0,?)')
      .run(id, user.id, purpose, phone, hash, now + TTL, sessionHash)
    db.prepare("INSERT INTO whatsapp_outbox(challenge_id,phone,ciphertext,status,available_at) VALUES(?,?,?,'pending',?)")
      .run(id, phone, sealOtp(config, code), now)
    return { ok: true }
  })
  // Never await the external provider on a public authentication endpoint.
  // Both enrolled and unknown numbers receive the same response shape without
  // inheriting the provider's latency or disclosing its errors.
  return issue
}

function verifyCode(db, config, phone, purpose, userId, code, now, sessionToken) {
  const row = purpose === 'login'
    ? db.prepare("SELECT c.*,u.active,u.whatsapp_phone FROM whatsapp_challenges c JOIN users u ON u.id=c.user_id WHERE c.phone=? AND c.purpose='login'").get(phone)
    : db.prepare("SELECT * FROM whatsapp_challenges WHERE user_id=? AND purpose='link'").get(userId)
  if (!row || row.expires_at <= now || row.attempts >= MAX_ATTEMPTS ||
    row.phone !== phone || (purpose === 'login' && (row.active !== 1 || row.whatsapp_phone !== phone))) {
    return null
  }
  const expected = Buffer.from(row.code_hash, 'hex')
  const supplied = Buffer.from(codeHash(config, row.id, purpose, phone, code, sessionToken), 'hex')
  if (!timingSafeEqual(expected, supplied)) {
    db.prepare('UPDATE whatsapp_challenges SET attempts=attempts+1 WHERE id=?').run(row.id)
    return null
  }
  return row
}

// Authentication is committed atomically with single-use OTP consumption.
export function finishWhatsappOtp(db, config, req, { phone, code, purpose, userId = null, sessionToken = null, mfaCode, revalidate = null }) {
  if (purpose === 'link' && (typeof sessionToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(sessionToken)))
    return { error: 'UNAUTHENTICATED' }
  if (!whatsappEnabled(config)) return { error: 'WHATSAPP_UNAVAILABLE' }
  if (!/^[0-9]{6}$/.test(code)) return { error: 'INVALID_CREDENTIALS' }
  const now = Date.now()
  return inTransaction(db, () => {
    purge(db, now)
    if (!allowAttempt(db, config, 'verify', phone, requestIp(req, config), now, [12, 40])) {
      return { error: 'TRY_LATER' }
    }
    if (purpose === 'link' && (!revalidate || !revalidate())) return { error: 'UNAUTHENTICATED' }
    const challenge = verifyCode(db, config, phone, purpose, userId, code, now, sessionToken)
    if (!challenge) return { error: 'INVALID_CREDENTIALS' }
    const user = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(challenge.user_id)
    if (!user) return { error: 'INVALID_CREDENTIALS' }
    if (purpose === 'login' && config.mode === 'production' && user.role === 'superadmin' && !user.mfa_secret_cipher)
      return { error: 'MFA_ENROLLMENT_REQUIRED' }
    if (purpose === 'login' && user.mfa_secret_cipher) {
      if (typeof mfaCode !== 'string' || !mfaCode.length) return { error: 'MFA_REQUIRED' }
      if (!consumeFactor(db, user, mfaCode, config)) {
        db.prepare('UPDATE whatsapp_challenges SET attempts=attempts+1 WHERE id=?').run(challenge.id)
        return { error: 'INVALID_CREDENTIALS' }
      }
    }
    if (purpose === 'link') {
      const already = db.prepare('SELECT id FROM users WHERE whatsapp_phone=? AND id<>?').get(phone, userId)
      if (already) return { error: 'WHATSAPP_PHONE_IN_USE' }
      db.prepare('UPDATE users SET whatsapp_phone=? WHERE id=? AND active=1').run(phone, userId)
      db.prepare("DELETE FROM whatsapp_challenges WHERE user_id=?").run(userId)
      revokeAllSessions(db, userId)
      audit(db, 'auth.whatsapp_linked', userId)
    } else {
      db.prepare('DELETE FROM whatsapp_challenges WHERE id=?').run(challenge.id)
      audit(db, 'auth.whatsapp_login', user.id)
    }
    return { token: createSession(db, user.id), user: publicUser(user) }
  })
}

/**
 * Durable, encrypted OTP delivery queue. The authenticated HTTP endpoint never
 * waits on Meta. BEGIN IMMEDIATE serializes claims across Node processes; an
 * interrupted claim is retried after its lease expires. Retry uses the same
 * code, avoiding competing OTPs after a process crash.
 */
export async function dispatchWhatsappOutbox(db, config) {
  if (!whatsappEnabled(config)) return 0
  let done = 0
  for (let i = 0; i < 10; i++) {
    const item = inTransaction(db, () => {
      const now = Date.now()
      // Remove expired challenges to avoid sending stale credentials after downtime.
      purge(db, now)
      const row = db.prepare(`
        SELECT o.challenge_id,o.phone,o.ciphertext FROM whatsapp_outbox o
        JOIN whatsapp_challenges c ON c.id=o.challenge_id
        WHERE (o.status='pending' OR (o.status='sending' AND o.locked_until <= ?))
          AND o.available_at <= ? AND c.expires_at > ?
        ORDER BY o.available_at,o.challenge_id LIMIT 1
      `).get(now, now, now)
      if (!row) return null
      db.prepare("UPDATE whatsapp_outbox SET status='sending',locked_until=?,attempts=attempts+1 WHERE challenge_id=?")
        .run(now + OUTBOX_LOCK_MS, row.challenge_id)
      return row
    })
    if (!item) break
    try {
      // The user may have revoked a number after the claim. Do not dispatch
      // challenges already removed by a concurrent account operation.
      if (!db.prepare(`SELECT 1 FROM whatsapp_challenges c JOIN users u ON u.id=c.user_id
        WHERE c.id=? AND u.active=1 AND (c.purpose='link' OR u.whatsapp_phone=c.phone)`)
        .get(item.challenge_id)) continue
      await sendViaMeta(config, item.phone, unsealOtp(config, item.ciphertext))
      db.prepare("UPDATE whatsapp_outbox SET status='sent',ciphertext=NULL,locked_until=0 WHERE challenge_id=?")
        .run(item.challenge_id)
      done++
    } catch {
      // A temporary provider outage does not invalidate a valid OTP. Retry the
      // SAME encrypted code with bounded backoff, up to three attempts or expiry.
      // No phone, code or provider token is written to logs.
      inTransaction(db, () => {
        const pending = db.prepare(`SELECT o.attempts,c.expires_at FROM whatsapp_outbox o
          JOIN whatsapp_challenges c ON c.id=o.challenge_id WHERE o.challenge_id=?`).get(item.challenge_id)
        if (!pending) return
        const now = Date.now()
        const backoff = (config.mode === 'test' ? 30 : 1000) * 2 ** Math.min(pending.attempts - 1, 2)
        if (pending.attempts >= 3 || now + backoff >= pending.expires_at) {
          db.prepare('DELETE FROM whatsapp_challenges WHERE id=?').run(item.challenge_id)
        } else {
          db.prepare("UPDATE whatsapp_outbox SET status='pending',available_at=?,locked_until=0 WHERE challenge_id=?")
            .run(now + backoff, item.challenge_id)
        }
      })
      done++
    }
  }
  return done
}

export function unlinkWhatsapp(db, user, revalidate) {
  return inTransaction(db, () => {
    if (!revalidate()) return { error: 'UNAUTHENTICATED' }
    db.prepare('UPDATE users SET whatsapp_phone=NULL WHERE id=?').run(user.id)
    db.prepare('DELETE FROM whatsapp_challenges WHERE user_id=?').run(user.id)
    revokeAllSessions(db, user.id)
    audit(db, 'auth.whatsapp_unlinked', user.id)
    return { token: createSession(db, user.id) }
  })
}

