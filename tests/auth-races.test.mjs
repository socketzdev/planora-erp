import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode } from '../server/mfa.mjs'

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
  // Deterministic race injection: change persisted credentials after the route
  // reads the original user row, before async scrypt finishes. No sleeps/timers.
  function onUserSnapshot(queryFragment, mutate) {
    const originalPrepare = db.prepare.bind(db)
    let fired = false
    db.prepare = sql => {
      const statement = originalPrepare(sql)
      if (typeof sql === 'string' && sql.includes(queryFragment)) {
        const originalGet = statement.get.bind(statement)
        statement.get = (...args) => {
          const row = originalGet(...args)
          if (row && !fired) {
            fired = true
            mutate()
          }
          return row
        }
      }
      return statement
    }
  }
  return { db, id, email, password, config, request, onUserSnapshot }
}

test('in-flight login cannot issue a session using a password replaced during scrypt', async t => {
  const f = await fixture(t)
  const latestHash = await hashPassword('changed-by-another-session-123!')
  f.onUserSnapshot('SELECT * FROM users WHERE email = ? AND active = 1', () => {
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
  f.onUserSnapshot('SELECT * FROM users WHERE email = ? AND active = 1', () => {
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
  f.onUserSnapshot('SELECT * FROM users WHERE id = ? AND active = 1', () => {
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


test('failed login COMMIT must not expose a rolled-back session cookie', async t => {
  const f = await fixture(t)
  const originalExec = f.db.exec.bind(f.db)
  let denyNextCommit = true
  f.db.exec = sql => {
    if (sql === 'COMMIT' && denyNextCommit) {
      denyNextCommit = false
      throw new Error('simulated SQLite commit failure')
    }
    return originalExec(sql)
  }
  const response = await f.request('/api/auth/login', { email: f.email, password: f.password })
  assert.equal(response.status, 500)
  assert.equal(response.cookie, undefined)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0)
})


test('stale MFA enrollment cannot overwrite a newer factor state', async t => {
  const f = await fixture(t)
  const login = await f.request('/api/auth/login', { email: f.email, password: f.password })
  assert.equal(login.status, 200)
  const started = await f.request('/api/auth/mfa/start', { password: f.password }, login.cookie)
  assert.equal(started.status, 200)
  const code = generateTotpCode(started.body.secret, Math.floor(Date.now() / 30000))
  const originalExec = f.db.exec.bind(f.db)
  let interrupted = false
  f.db.exec = sql => {
    if (sql === 'BEGIN IMMEDIATE' && !interrupted) {
      interrupted = true
      // Simulates another process cancelling the pending secret while our
      // valid TOTP confirmation was waiting for the SQLite write lock.
      f.db.prepare('UPDATE users SET mfa_pending_cipher=NULL,mfa_pending_until=NULL WHERE id=?').run(f.id)
    }
    return originalExec(sql)
  }
  const confirmed = await f.request('/api/auth/mfa/confirm', { code }, login.cookie)
  assert.equal(confirmed.status, 409)
  assert.equal(confirmed.body?.code, 'MFA_ENROLLMENT_CHANGED')
  const user = f.db.prepare('SELECT mfa_secret_cipher,mfa_pending_cipher FROM users WHERE id=?').get(f.id)
  assert.equal(user.mfa_secret_cipher, null)
  assert.equal(user.mfa_pending_cipher, null)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id=?').get(f.id).n, 0)
})
