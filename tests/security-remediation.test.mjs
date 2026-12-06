import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { generateTotpCode } from '../server/mfa.mjs'

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const email = 'sensitive@example.com'
  const password = 'correct-horse-battery-test!'
  const userId = randomUUID(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES (?,?,?,?,?,?)')
    .run(userId, email, await hashPassword(password), now, now, 'superadmin')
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
      cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  const login = await request('/api/auth/login', { email, password })
  assert.equal(login.status, 200)
  return { db, config, request, cookie: login.cookie, password, email }
}

test('repeated wrong passwords on authenticated sensitive actions are blocked', async t => {
  const { db, request, cookie } = await fixture(t)
  for (let i = 0; i < 5; i++) {
    const failure = await request('/api/auth/change-password', { password: 'wrong-' + i, newPassword: 'new-password-strong-123!' }, cookie)
    assert.equal(failure.status, 401)
  }
  const blocked = await request('/api/auth/change-password', { password: 'wrong-5', newPassword: 'new-password-strong-123!' }, cookie)
  assert.equal(blocked.status, 429)
  assert.equal(blocked.payload.code, 'TRY_LATER')
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM auth_audit WHERE event = 'auth.sensitive_password_failed'").get().n, 5)
})

test('TOTP enrollment invalidates pending secret after repeated failures', async t => {
  const { db, request, cookie, password } = await fixture(t)
  const start = await request('/api/auth/mfa/start', { password }, cookie)
  assert.equal(start.status, 200)
  const nowStep = Math.floor(Date.now() / 30000)
  const valid = generateTotpCode(start.payload.secret, nowStep)
  const invalid = valid === '000000' ? '999999' : '000000'
  for (let i = 0; i < 5; i++) {
    const result = await request('/api/auth/mfa/confirm', { code: invalid }, cookie)
    assert.equal(result.status, 401)
  }
  const pending = db.prepare('SELECT mfa_pending_cipher FROM users WHERE email = ?').get('sensitive@example.com')
  assert.equal(pending.mfa_pending_cipher, null)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM auth_audit WHERE event = 'auth.mfa_enrollment_blocked'").get().n, 1)
  const locked = await request('/api/auth/mfa/confirm', { code: valid }, cookie)
  assert.equal(locked.status, 400)
  assert.equal(locked.payload.code, 'MFA_NOT_STARTED')
})

test('schema includes auditable migration versions', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const versions = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)
  assert.deepEqual(versions, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26])
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'admin_audit'").get().n, 1)
})

