import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret } from '../server/mfa.mjs'

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const id = randomUUID()
  const email = 'auth-race@example.test'
  const password = 'original-very-strong-password-123!'
  const hash = await hashPassword(password)
  const now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(id,email,hash,now,now)
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const url = 'http://127.0.0.1:' + server.address().port

  async function request(path, data, cookie) {
    const headers = { 'content-type': 'application/json', origin: config.origin }
    if (cookie) headers.cookie = cookie
    const response = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(data) })
    return { status: response.status, body: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  // The app's server callback is registered first; this listener executes after
  // it snapshots credentials and suspends on async scrypt. No sleeps or timers.
  function onRequest(path, mutate) {
    let count = 0
    server.on('request', req => {
      if (req.url === path && count++ === 0) mutate()
    })
  }
  return { db, id, email, password, config, request, onRequest }
}

test('in-flight login cannot issue a session using a password replaced during scrypt', async t => {
  const f = await fixture(t)
  const latestHash = await hashPassword('changed-by-another-session-123!')
  f.onRequest('/api/auth/login', () => {
    f.db.prepare('UPDATE users SET password_hash=?,password_changed_at=? WHERE id=?')
      .run(latestHash,Date.now(),f.id)
  })
  const response = await f.request('/api/auth/login',{email:f.email,password:f.password})
  assert.equal(response.status,401)
  assert.equal(f.db.prepare('SELECT password_hash FROM users WHERE id=?').get(f.id).password_hash,latestHash)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,0)
})

test('in-flight login cannot bypass MFA enabled during password verification', async t => {
  const f = await fixture(t)
  const cipher = encryptSecret(createTotpSecret(),f.config.encryptionKey)
  f.onRequest('/api/auth/login', () => {
    f.db.prepare('UPDATE users SET mfa_secret_cipher=? WHERE id=?').run(cipher,f.id)
  })
  const response = await f.request('/api/auth/login',{email:f.email,password:f.password})
  assert.equal(response.status,401)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,0)
})

test('revoked session cannot finish an in-flight password change or overwrite newer credentials', async t => {
  const f = await fixture(t)
  const login = await f.request('/api/auth/login',{email:f.email,password:f.password})
  assert.equal(login.status,200)
  const latestHash = await hashPassword('operator-reset-password-123!')
  f.onRequest('/api/auth/change-password', () => {
    f.db.prepare('UPDATE users SET password_hash=?,password_changed_at=? WHERE id=?')
      .run(latestHash,Date.now(),f.id)
    f.db.prepare('DELETE FROM sessions WHERE user_id=?').run(f.id)
  })
  const response = await f.request('/api/auth/change-password',{
    password:f.password,newPassword:'concurrent-overwrite-password-123!',
  },login.cookie)
  assert.equal(response.status,401)
  assert.equal(f.db.prepare('SELECT password_hash FROM users WHERE id=?').get(f.id).password_hash,latestHash)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n,0)
})
