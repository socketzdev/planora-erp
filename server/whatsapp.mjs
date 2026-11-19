import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { createSession, audit, requestIp, revokeAllSessions, publicUser, consumeFactor } from './store.mjs'

const WINDOW = 15 * 60 * 1000
const TTL = 5 * 60 * 1000
const MAX_ATTEMPTS = 5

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
  db.prepare('DELETE FROM whatsapp_limits WHERE window_start < ?').run(now - WINDOW)
}

async function sendViaMeta(config, phone, code) {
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
    const id = randomUUID()
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const hash = codeHash(config, id, purpose, phone, code, sessionToken)
    db.prepare('DELETE FROM whatsapp_challenges WHERE user_id=? AND purpose=?').run(user.id, purpose)
    db.prepare('INSERT INTO whatsapp_challenges(id,user_id,purpose,phone,code_hash,expires_at,attempts) VALUES(?,?,?,?,?,?,0)')
      .run(id, user.id, purpose, phone, hash, now + TTL)
    return { ok: true, id, code }
  })
  if (issue.error || !issue.id) return issue
  try {
    await sendViaMeta(config, phone, issue.code)
  } catch {
    // Never expose provider errors or account existence on the public login endpoint.
    db.prepare('DELETE FROM whatsapp_challenges WHERE id=?').run(issue.id)
    return purpose === 'link' ? { error: 'WHATSAPP_SEND_FAILED' } : { ok: true }
  }
  return { ok: true }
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

