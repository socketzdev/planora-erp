import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'

async function fixture(t) {
  const config = {
    mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '',
  }
  const db = openDatabase(':memory:')
  const password = 'correct-horse-battery-test!'
  const passwordHash = await hashPassword(password)
  const now = Date.now()
  const adminId = randomUUID(), memberId = randomUUID()
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)')
  insert.run(adminId, 'admin@example.com', passwordHash, now, now, 'superadmin')
  insert.run(memberId, 'member@example.com', passwordHash, now, now, 'user')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(path, data, cookie, origin = config.origin) {
    const headers = {}
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers.Origin = origin
    }
    if (cookie) headers.Cookie = cookie
    const response = await fetch(base + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'manual',
    })
    return {
      status: response.status,
      payload: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    }
  }
  async function signIn(email) {
    const result = await request('/api/auth/login', { email, password })
    assert.equal(result.status, 200)
    return result
  }
  return { db, request, signIn }
}

test('superadmin overview is session-protected and restricted by server role', async t => {
  const { request, signIn } = await fixture(t)
  assert.equal((await request('/api/admin/overview')).status, 401)
  const member = await signIn('member@example.com')
  assert.equal(member.payload.user.role, 'user')
  assert.equal((await request('/api/admin/overview', undefined, member.cookie)).status, 403)
  assert.equal((await request('/api/admin/companies', { name: 'Member Company' }, member.cookie)).status, 403)
  const admin = await signIn('admin@example.com')
  assert.equal(admin.payload.user.role, 'superadmin')
  const overview = await request('/api/admin/overview', undefined, admin.cookie)
  assert.equal(overview.status, 200)
  assert.equal(overview.payload.summary.totalCompanies, 0)
  assert.equal(overview.payload.trend.length, 12)
  assert.deepEqual(overview.payload.companies, [])
})

test('create company validates inputs and origin; overview reflects persisted data', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  assert.equal((await request('/api/admin/companies', { name: 'Bella Pizza' }, admin.cookie, 'https://evil.example')).status, 403)
  assert.equal((await request('/api/admin/companies', { name: 'x' }, admin.cookie)).status, 400)
  assert.equal((await request('/api/admin/companies', { name: 'Bella Pizza', platform: 'unknown' }, admin.cookie)).status, 400)
  const created = await request('/api/admin/companies', {
    name: 'Bella Pizza', phone: '(17) 99999-9999', platform: 'food',
  }, admin.cookie)
  assert.equal(created.status, 201)
  assert.equal(created.payload.company.name, 'Bella Pizza')
  assert.equal(created.payload.company.status, 'active')
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM companies').get().total, 1)
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM auth_audit WHERE event = 'admin.company_created'").get().total, 1)
  const overview = await request('/api/admin/overview', undefined, admin.cookie)
  assert.equal(overview.payload.summary.totalCompanies, 1)
  assert.equal(overview.payload.summary.activeCompanies, 1)
  assert.equal(overview.payload.summary.newThisMonth, 1)
  assert.equal(overview.payload.trend.at(-1).total, 1)
  assert.equal(overview.payload.platforms[0].companies, 1)
  assert.equal(overview.payload.companies[0].phone, '(17) 99999-9999')
})

test('a revoked superadmin role takes effect without waiting for the old session to expire', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  assert.equal((await request('/api/admin/overview', undefined, admin.cookie)).status, 200)
  db.prepare("UPDATE users SET role = 'user' WHERE email = 'admin@example.com'").run()
  assert.equal((await request('/api/admin/overview', undefined, admin.cookie)).status, 403)
})
