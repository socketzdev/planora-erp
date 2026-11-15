import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { generateTotpCode } from '../server/mfa.mjs'

async function fixture(t) {
  const config = {
    mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32),
    trustedProxyIp: '',
  }
  const db = openDatabase(':memory:')
  const email = 'owner@example.com'
  const password = 'correct-horse-battery-test!'
  const hash = await hashPassword(password)
  const id = randomUUID(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(id, email, hash, now, now)
  const server = createApiServer({ config, db })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const url = `http://127.0.0.1:${server.address().port}`
  async function request(route, data, cookie, origin = config.origin) {
    const headers = {}
    if (data !== undefined) { headers['content-type'] = 'application/json'; headers.origin = origin }
    if (cookie) headers.cookie = cookie
    const response = await fetch(url + route, {
      method: data === undefined ? 'GET' : 'POST',
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'manual',
    })
    const payload = response.status === 204 ? null : await response.json()
    return { status: response.status, payload, cookie: response.headers.get('set-cookie')?.split(';')[0], headers: response.headers }
  }
  return { db, config, request, email, password, id }
}

test('login, session verification and logout are real and origin-protected', async t => {
  const f = await fixture(t)
  assert.equal((await f.request('/api/health')).payload.ok, true)
  assert.equal((await f.request('/api/auth/me')).status, 401)
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: f.password }, null, 'https://evil.example')).status, 403)
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: 'wrong' })).status, 401)
  const login = await f.request('/api/auth/login', { email: f.email, password: f.password })
  assert.equal(login.status, 200)
  assert.equal(login.payload.user.email, f.email)
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  assert.equal((await f.request('/api/auth/me', undefined, login.cookie)).payload.user.email, f.email)
  assert.equal((await f.request('/api/auth/logout', {}, login.cookie)).status, 204)
  assert.equal((await f.request('/api/auth/me', undefined, login.cookie)).status, 401)
})

test('password change revokes the old session and old password', async t => {
  const f = await fixture(t)
  const original = await f.request('/api/auth/login', { email: f.email, password: f.password })
  const changed = await f.request('/api/auth/change-password', {
    password: f.password, newPassword: 'much-better-password-123!',
  }, original.cookie)
  assert.equal(changed.status, 204)
  assert.equal((await f.request('/api/auth/me', undefined, original.cookie)).status, 401)
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: f.password })).status, 401)
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: 'much-better-password-123!' })).status, 200)
})

test('MFA can be enabled; recovery code is required when TOTP step was just consumed and cannot be reused', async t => {
  const f = await fixture(t)
  const login = await f.request('/api/auth/login', { email: f.email, password: f.password })
  const start = await f.request('/api/auth/mfa/start', { password: f.password }, login.cookie)
  assert.equal(start.status, 200)
  assert.match(start.payload.otpauthUrl, /^otpauth:\/\/totp\//)
  const code = generateTotpCode(start.payload.secret, Math.floor(Date.now() / 30000))
  const confirm = await f.request('/api/auth/mfa/confirm', { code }, login.cookie)
  assert.equal(confirm.status, 200)
  assert.equal(confirm.payload.recoveryCodes.length, 10)
  assert.equal((await f.request('/api/auth/me', undefined, login.cookie)).status, 401)
  const challenge = await f.request('/api/auth/login', { email: f.email, password: f.password })
  assert.equal(challenge.status, 401)
  assert.equal(challenge.payload.code, 'MFA_REQUIRED')
  const recovery = confirm.payload.recoveryCodes[0]
  const reLogin = await f.request('/api/auth/login', { email: f.email, password: f.password, code: recovery })
  assert.equal(reLogin.status, 200)
  assert.equal(reLogin.payload.user.mfaEnabled, true)
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: f.password, code: recovery })).status, 401)
})

test('repeated invalid logins lead to rate limit', async t => {
  const f = await fixture(t)
  for (let i = 0; i < 8; i++) {
    assert.equal((await f.request('/api/auth/login', { email: f.email, password: 'incorrect-password' })).status, 401)
  }
  assert.equal((await f.request('/api/auth/login', { email: f.email, password: f.password })).status, 429)
})

test('malformed input is rejected without exposure of details', async t => {
  const f = await fixture(t)
  const malformed = await f.request('/api/auth/login', { email: ['a'], password: {} })
  assert.equal(malformed.status, 401)
  const unknown = await f.request('/api/auth/unknown', {})
  assert.equal(unknown.status, 404)
})
