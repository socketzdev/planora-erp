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
  async function request(path, data, cookie, origin = config.origin, method) {
    const headers = {}
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers.Origin = origin
    }
    if (cookie) headers.Cookie = cookie
    const response = await fetch(base + path, {
      method: method ?? (data === undefined ? 'GET' : 'POST'),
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
  assert.equal(overview.payload.weeklyTrend.length, 7)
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


test('company list uses server-side pagination over more than 100 records', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  const current = Date.now()
  const insert = db.prepare(
    'INSERT INTO companies(id,name,slug,platform,status,created_at,created_by) ' +
    "VALUES (?, ?, ?, 'food', 'active', ?, (SELECT id FROM users WHERE email = 'admin@example.com'))"
  )
  for (let i = 0; i < 105; i++) {
    insert.run(randomUUID(), 'Empresa ' + String(i).padStart(3, '0'), 'empresa-' + i, current - i * 1000)
  }
  const first = await request('/api/admin/companies?page=1&limit=20', undefined, admin.cookie)
  assert.equal(first.status, 200)
  assert.equal(first.payload.total, 105)
  assert.equal(first.payload.pages, 6)
  assert.equal(first.payload.companies.length, 20)
  const last = await request('/api/admin/companies?page=6&limit=20', undefined, admin.cookie)
  assert.equal(last.payload.companies.length, 5)
  const search = await request('/api/admin/companies?search=Empresa%20104', undefined, admin.cookie)
  assert.equal(search.payload.total, 1)
  assert.equal(search.payload.companies[0].name, 'Empresa 104')
  const overview = await request('/api/admin/overview', undefined, admin.cookie)
  assert.equal(overview.payload.summary.totalCompanies, 105)
  assert.equal(overview.payload.companies.length, 5)
  const tooHigh = await request('/api/admin/companies?page=100&limit=20', undefined, admin.cookie)
  assert.equal(tooHigh.status, 200)
  assert.equal(tooHigh.payload.page, 6)
  assert.equal(tooHigh.payload.companies.length, 5)
  assert.equal((await request('/api/admin/companies?limit=101', undefined, admin.cookie)).status, 400)
  assert.equal((await request('/api/admin/companies?search=%25', undefined, admin.cookie)).payload.total, 0)
})

test('company status updates enforce origin, role, audit and summary', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  const member = await signIn('member@example.com')
  const created = await request('/api/admin/companies', { name: 'Empresa Exemplo' }, admin.cookie)
  const id = created.payload.company.id
  assert.equal((await request('/api/admin/companies/' + id, { status: 'inactive' }, member.cookie, undefined, 'PATCH')).status, 403)
  assert.equal((await request('/api/admin/companies/' + id, { status: 'inactive' }, admin.cookie, 'https://evil.example', 'PATCH')).status, 403)
  assert.equal((await request('/api/admin/companies/' + id, { status: 'unknown' }, admin.cookie, undefined, 'PATCH')).status, 400)
  const updated = await request('/api/admin/companies/' + id, { status: 'inactive' }, admin.cookie, undefined, 'PATCH')
  assert.equal(updated.status, 200)
  assert.equal(updated.payload.company.status, 'inactive')
  const stats = await request('/api/admin/overview', undefined, admin.cookie)
  assert.equal(stats.payload.summary.activeCompanies, 0)
  assert.equal(stats.payload.summary.inactiveCompanies, 1)
  assert.equal((await request('/api/admin/companies?status=inactive', undefined, admin.cookie)).payload.total, 1)
  const audit = db.prepare('SELECT event, entity_id, actor_id FROM admin_audit WHERE entity_id = ? ORDER BY created_at').all(id)
  assert.equal(audit.length, 3)
  assert.equal(audit[2].event, 'admin.company_status_changed')
  assert.equal(audit[2].entity_id, id)
  const changedAgain = await request('/api/admin/companies/' + id, { status: 'inactive' }, admin.cookie, undefined, 'PATCH')
  assert.equal(changedAgain.status, 200)
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM admin_audit WHERE entity_id = ?').get(id).total, 3)
})

test('HTTP registration idempotency returns 201 once and 200 on safe replay', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  const idempotencyKey = randomUUID()
  const payload = { name: 'Café Central', idempotencyKey }
  const first = await request('/api/admin/companies', payload, admin.cookie)
  assert.equal(first.status, 201)
  const again = await request('/api/admin/companies', payload, admin.cookie)
  assert.equal(again.status, 200)
  assert.equal(again.payload.company.id, first.payload.company.id)
  const conflict = await request('/api/admin/companies', { name: 'Café Diferente', idempotencyKey }, admin.cookie)
  assert.equal(conflict.status, 409)
  assert.equal(conflict.payload.code, 'IDEMPOTENCY_CONFLICT')
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM companies').get().total, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM company_settings').get().total, 1)
})
