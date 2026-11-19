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


test('superadmin can edit company identity, remove phone and view an accurate audit trail', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  const created = await request('/api/admin/companies',
    { name: 'Original Pizzaria', phone: '(17) 99999-9999' }, admin.cookie)
  assert.equal(created.status, 201)
  const id = created.payload.company.id

  const edited = await request('/api/admin/companies/' + id,
    { name: '  Nova    Pizzaria ', phone: '' }, admin.cookie, undefined, 'PATCH')
  assert.equal(edited.status, 200)
  assert.equal(edited.payload.company.name, 'Nova Pizzaria')
  assert.equal(edited.payload.company.phone, '')
  assert.equal(edited.payload.company.setupStatus, 'ready')
  assert.equal(db.prepare('SELECT phone FROM companies WHERE id=?').get(id).phone, null)

  const auditCount = db.prepare(
    "SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id=? AND event='admin.company_updated'"
  ).get(id).n
  assert.equal(auditCount, 1)
  const noop = await request('/api/admin/companies/' + id,
    { name: 'Nova Pizzaria', phone: '' }, admin.cookie, undefined, 'PATCH')
  assert.equal(noop.status, 200)
  assert.equal(db.prepare(
    "SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id=? AND event='admin.company_updated'"
  ).get(id).n, auditCount)

  const history = await request('/api/admin/companies/' + id + '/activity?limit=2&page=1', undefined, admin.cookie)
  assert.equal(history.status, 200)
  assert.equal(history.payload.page, 1)
  assert.equal(history.payload.events.length, 2)
  assert.equal(history.payload.events[0].event, 'admin.company_updated')
  assert.equal(history.payload.events[0].actorEmail, 'admin@example.com')
  assert.equal(JSON.stringify(history.payload).includes('99999-9999'), false)
  assert.equal(history.payload.total >= 3, true)
  const second = await request('/api/admin/companies/' + id + '/activity?limit=2&page=2', undefined, admin.cookie)
  assert.equal(second.status, 200)
  assert.notEqual(second.payload.events[0].id, history.payload.events[0].id)

  const list = await request('/api/admin/companies?search=Nova%20Pizzaria', undefined, admin.cookie)
  assert.equal(list.payload.total, 1)
  assert.equal(list.payload.companies[0].phone, '')
})

test('company editor and history reject cross-origin, unprivileged and unsupported mutations', async t => {
  const { db, request, signIn } = await fixture(t)
  const admin = await signIn('admin@example.com')
  const member = await signIn('member@example.com')
  const created = await request('/api/admin/companies', { name: 'Segura Ltda' }, admin.cookie)
  const id = created.payload.company.id
  const path = '/api/admin/companies/' + id
  assert.equal((await request(path, { name: 'Hacked Name' }, member.cookie, undefined, 'PATCH')).status, 403)
  assert.equal((await request(path + '/activity', undefined, member.cookie)).status, 403)
  assert.equal((await request(path, { name: 'Hacked Name' }, admin.cookie, 'https://other.example', 'PATCH')).status, 403)
  for (const body of [
    {}, { id: randomUUID() }, { name: 'x' }, { name: 'valid name', role: 'superadmin' },
    { name: 123 }, { phone: '<script>' }, { status: 'suspended' },
    { setupStatus: 'ready' }, { createdBy: 'bad' }, { phone: null }, { name: 'a\u0000bc' },
  ]) {
    const result = await request(path, body, admin.cookie, undefined, 'PATCH')
    assert.equal(result.status, 400, JSON.stringify(body))
  }
  assert.equal(db.prepare('SELECT name FROM companies WHERE id=?').get(id).name, 'Segura Ltda')
  assert.equal((await request(path + '/activity?limit=51', undefined, admin.cookie)).status, 400)
  assert.equal((await request(path + '/activity?page=-1', undefined, admin.cookie)).status, 400)
  assert.equal((await request('/api/admin/companies/' + randomUUID() + '/activity', undefined, admin.cookie)).status, 404)
  const status = await request(path, { status: 'inactive' }, admin.cookie, undefined, 'PATCH')
  assert.equal(status.status, 200)
  assert.equal(status.payload.company.status, 'inactive')
  assert.equal((await request(path + '/activity', undefined, admin.cookie)).payload.events[0].event, 'admin.company_status_changed')
})
