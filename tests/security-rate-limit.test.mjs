import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'

const PASSWORD = 'correct-horse-battery-test!'
const KEY = randomBytes(32)

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: KEY, trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const email = 'ratelimit@example.com'
  const userId = randomUUID(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES (?,?,?,?,?,?)')
    .run(userId, email, await hashPassword(PASSWORD), now, now, 'superadmin')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(route, body, cookie) {
    const headers = body === undefined ? {} : { origin: config.origin, 'content-type': 'application/json' }
    if (cookie) headers.cookie = cookie
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, payload: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
      retryAfter: response.headers.get('retry-after') }
  }
  const login = await request('/api/auth/login', { email, password: PASSWORD })
  assert.equal(login.status, 200)
  return { db, config, request, cookie: login.cookie }
}

test('authenticated auth scope allows 120 requests, then 429 with Retry-After', async t => {
  const { request, cookie } = await fixture(t)
  for (let i = 0; i < 120; i++) {
    const result = await request('/api/auth/me', undefined, cookie)
    assert.equal(result.status, 200, `request ${i + 1}`)
  }
  const limited = await request('/api/auth/me', undefined, cookie)
  assert.equal(limited.status, 429)
  assert.equal(limited.payload.code, 'TRY_LATER')
  assert.equal(limited.retryAfter, '60')
})

test('anonymous auth scope has a lower limit', async t => {
  const { db, request } = await fixture(t)
  // The fixture login itself is one anonymous auth request in the same
  // fixed window; clear the counters so this test measures the anonymous
  // budget exactly instead of depending on minute-boundary timing.
  db.prepare('DELETE FROM api_rate_limits').run()
  for (let i = 0; i < 60; i++) {
    const result = await request('/api/auth/me')
    assert.equal(result.status, 401, `request ${i + 1}`)
  }
  const limited = await request('/api/auth/me')
  assert.equal(limited.status, 429)
  assert.equal(limited.payload.code, 'TRY_LATER')
})

test('billing scope is stricter than admin scope', async t => {
  const { request, cookie } = await fixture(t)
  for (let i = 0; i < 60; i++) {
    const result = await request('/api/admin/billing', undefined, cookie)
    assert.equal(result.status, 200, `billing request ${i + 1}`)
  }
  const limited = await request('/api/admin/billing', undefined, cookie)
  assert.equal(limited.status, 429)
  // A different scope still has budget left.
  const overview = await request('/api/admin/overview', undefined, cookie)
  assert.equal(overview.status, 200)
})

test('an expired window resets the counter', async t => {
  const { db, request } = await fixture(t)
  for (let i = 0; i < 60; i++) await request('/api/auth/me')
  assert.equal((await request('/api/auth/me')).status, 429)
  db.prepare('UPDATE api_rate_limits SET window_start = ?').run(Date.now() - 61 * 1000)
  const again = await request('/api/auth/me')
  assert.equal(again.status, 401) // anonymous again, but no longer rate limited
})

test('rate limiting never opens a transaction: stale-MFA confirm still returns 409', async t => {
  const { db, request } = await fixture(t)
  // Mirror of the auth-races stale-enrollment case, run with the API rate
  // limiter in front: a pending secret cancelled while a valid TOTP
  // confirmation waits for the write lock must answer 409
  // MFA_ENROLLMENT_CHANGED. A limiter that opened a transaction before
  // routing used to turn this into a 400.
  const { generateTotpCode } = await import('../server/mfa.mjs')
  const userId = db.prepare('SELECT id FROM users WHERE email = ?').get('ratelimit@example.com').id
  const login = await request('/api/auth/login', { email: 'ratelimit@example.com', password: PASSWORD })
  assert.equal(login.status, 200)
  const started = await request('/api/auth/mfa/start', { password: PASSWORD }, login.cookie)
  assert.equal(started.status, 200)
  const code = generateTotpCode(started.payload.secret, Math.floor(Date.now() / 30000))
  const originalExec = db.exec.bind(db)
  let interrupted = false
  db.exec = sql => {
    if (sql === 'BEGIN IMMEDIATE' && !interrupted) {
      interrupted = true
      // Simulates another process cancelling the pending secret while our
      // valid TOTP confirmation was waiting for the SQLite write lock.
      db.prepare('UPDATE users SET mfa_pending_cipher=NULL,mfa_pending_until=NULL WHERE id=?').run(userId)
    }
    return originalExec(sql)
  }
  try {
    const confirmed = await request('/api/auth/mfa/confirm', { code }, login.cookie)
    assert.equal(confirmed.status, 409)
    assert.equal(confirmed.payload.code, 'MFA_ENROLLMENT_CHANGED')
  } finally {
    db.exec = originalExec
  }
  const user = db.prepare('SELECT mfa_secret_cipher,mfa_pending_cipher FROM users WHERE id=?').get(userId)
  assert.equal(user.mfa_secret_cipher, null)
  assert.equal(user.mfa_pending_cipher, null)
})
