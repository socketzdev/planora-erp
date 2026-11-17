import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'
import { hashPassword } from '../server/password.mjs'
import { adminTenantSummary, tenantContext } from '../server/tenancy.mjs'

async function fixture(t) {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const password = 'tenant-scope-password-test-123!'
  const hash = await hashPassword(password)
  const ids = {
    admin: randomUUID(), alice: randomUUID(), bob: randomUUID(), stranger: randomUUID(),
  }
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for (const [key, id] of Object.entries(ids)) {
    insert.run(id, key + '@example.test', hash, key === 'admin' ? 'superadmin' : 'user', now, now)
  }
  const tenantA = createCompany(db, { id: ids.admin }, { name: 'Restaurante Alfa' }).company.id
  const tenantB = createCompany(db, { id: ids.admin }, { name: 'Restaurante Beta' }).company.id
  const membership = db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)')
  membership.run(tenantA, ids.alice, 'owner', now)
  membership.run(tenantA, ids.stranger, 'member', now)
  membership.run(tenantB, ids.bob, 'owner', now)
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(path, body, cookie, method, origin = config.origin) {
    const headers = cookie ? { Cookie: cookie } : {}
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      headers.Origin = origin
    } else if (method === 'PATCH') {
      headers.Origin = origin
    }
    const res = await fetch(base + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: res.status, payload: await res.json().catch(() => null) }
  }
  async function login(user) {
    const res = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: config.origin },
      body: JSON.stringify({ email: user + '@example.test', password }),
    })
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  return { db, ids, tenantA, tenantB, request, login }
}

test('tenant membership lists only explicitly assigned active company records', async t => {
  const { request, login, tenantA, tenantB } = await fixture(t)
  assert.equal((await request('/api/tenants')).status, 401)
  const alice = await login('alice'), bob = await login('bob'), admin = await login('admin')
  const alpha = await request('/api/tenants', undefined, alice)
  assert.equal(alpha.status, 200)
  assert.deepEqual(alpha.payload.companies.map(company => company.id), [tenantA])
  assert.equal(alpha.payload.companies[0].permission, 'owner')
  const beta = await request('/api/tenants', undefined, bob)
  assert.deepEqual(beta.payload.companies.map(company => company.id), [tenantB])
  assert.deepEqual((await request('/api/tenants', undefined, admin)).payload.companies, [],
    'Superadmin has no automatic customer-data access')
})

test('tenant settings are inaccessible across companies, including to Superadmin', async t => {
  const { db, ids, request, login, tenantA, tenantB } = await fixture(t)
  const alice = await login('alice'), bob = await login('bob'), admin = await login('admin')
  const allowed = await request('/api/tenants/' + tenantA + '/settings', undefined, alice)
  assert.equal(allowed.status, 200)
  assert.equal(allowed.payload.settings.companyId, tenantA)
  assert.equal(allowed.payload.settings.timezone, 'America/Sao_Paulo')
  for (const denied of [bob, admin]) {
    const response = await request('/api/tenants/' + tenantA + '/settings', undefined, denied)
    assert.equal(response.status, 404)
    assert.equal(response.payload.code, 'TENANT_NOT_FOUND')
  }
  const absent = await request('/api/tenants/' + randomUUID() + '/settings', undefined, alice)
  assert.equal(absent.status, 404)
  assert.equal(absent.payload.code, 'TENANT_NOT_FOUND')
  assert.equal((await request('/api/tenants/not-an-id/settings', undefined, alice)).status, 404)
  assert.equal((await request('/api/tenants/' + tenantB + '/settings', undefined, alice)).status, 404)
  assert.equal(tenantContext(db, { id: ids.admin }, tenantA), null)
})

test('only explicitly bound tenant owners may update timezone; writes cannot cross tenant', async t => {
  const { db, ids, request, login, tenantA, tenantB } = await fixture(t)
  const alice = await login('alice'), bob = await login('bob'), member = await login('stranger')
  const pathA = '/api/tenants/' + tenantA + '/settings'
  assert.equal((await request(pathA, { timezone: 'America/Manaus' }, member, 'PATCH')).status, 403)
  assert.equal((await request(pathA, { timezone: 'America/Manaus' }, bob, 'PATCH')).status, 404)
  assert.equal((await request(pathA, { timezone: 'America/Manaus' }, alice, 'PATCH', 'https://evil.example')).status, 403)
  assert.equal((await request(pathA, { timezone: 'Bad/Timezone' }, alice, 'PATCH')).status, 400)
  assert.equal((await request(pathA, { timezone: 'America/Manaus', companyId: tenantB }, alice, 'PATCH')).status, 400)
  assert.equal((await request(pathA, { timezone: 'America/Manaus' }, alice, 'PATCH')).status, 200)
  assert.equal((await request(pathA, { timezone: 'America/Manaus' }, alice, 'PATCH')).status, 200)
  assert.equal((await request(pathA, undefined, alice)).payload.settings.timezone, 'America/Manaus')
  assert.equal((await request('/api/tenants/' + tenantB + '/settings', undefined, bob)).payload.settings.timezone, 'America/Sao_Paulo')
  const audits = db.prepare('SELECT company_id,actor_id,event,details_json FROM tenant_audit').all()
  assert.equal(audits.length, 1)
  assert.equal(audits[0].company_id, tenantA)
  assert.equal(audits[0].actor_id, ids.alice)
  assert.equal(audits[0].event, 'tenant.settings_timezone_changed')
  assert.equal(JSON.parse(audits[0].details_json).previousTimezone, 'America/Sao_Paulo')
})

test('inactive companies, revoked membership and disabled users lose tenant access immediately', async t => {
  const { db, ids, tenantA, tenantB, request, login } = await fixture(t)
  const alice = await login('alice'), bob = await login('bob')
  assert.equal((await request('/api/tenants/' + tenantA + '/settings', undefined, alice)).status, 200)
  db.prepare("UPDATE companies SET status = 'inactive' WHERE id = ?").run(tenantA)
  assert.deepEqual((await request('/api/tenants', undefined, alice)).payload.companies, [])
  assert.equal((await request('/api/tenants/' + tenantA + '/settings', undefined, alice)).status, 404)
  db.prepare("UPDATE companies SET status = 'active' WHERE id = ?").run(tenantA)
  db.prepare('DELETE FROM company_memberships WHERE company_id = ? AND user_id = ?').run(tenantA, ids.alice)
  assert.equal((await request('/api/tenants/' + tenantA + '/settings', undefined, alice)).status, 404)
  db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(ids.bob)
  assert.equal((await request('/api/tenants/' + tenantB + '/settings', undefined, bob)).status, 401)
})

test('Superadmin can inspect isolated company structure, never tenant-private settings routes by default', async t => {
  const { db, tenantA, request, login } = await fixture(t)
  const alice = await login('alice'), admin = await login('admin')
  const route = '/api/admin/companies/' + tenantA + '/isolation'
  assert.equal((await request(route)).status, 401)
  assert.equal((await request(route, undefined, alice)).status, 403)
  const response = await request(route, undefined, admin)
  assert.equal(response.status, 200)
  assert.equal(response.payload.isolation.members.total, 2)
  assert.equal(response.payload.isolation.members.owners, 1)
  assert.equal(response.payload.isolation.setupStatus, 'not_configured')
  assert.equal(response.payload.isolation.settings.timezone, 'America/Sao_Paulo')
  assert.ok(!JSON.stringify(response.payload).includes('example.test'))
  assert.equal((await request('/api/admin/companies/' + randomUUID() + '/isolation', undefined, admin)).status, 404)
  assert.equal(adminTenantSummary(db, tenantA).members.total, 2)
})

test('v4 migration preserves existing company data, is additive and enforces foreign keys', () => {
  const directory = mkdtempSync(join(tmpdir(), 'planora-tenancy-'))
  const path = join(directory, 'planora.sqlite')
  let db
  try {
    db = openDatabase(path)
    const now = Date.now()
    const user = randomUUID()
    db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)")
      .run(user, 'owner@example.test', 'hash-for-schema-test', now, now, 'user')
    const company = randomUUID()
    db.prepare("INSERT INTO companies(id,name,slug,platform,status,created_at,created_by) VALUES(?,?,?,?,?,?,?)")
      .run(company, 'Legado', 'legado', 'food', 'active', now, user)
    db.exec('DROP TABLE tenant_audit; DROP TABLE company_memberships; DELETE FROM schema_migrations WHERE version=4')
    db.close()
    db = openDatabase(path)
    assert.equal(db.prepare('SELECT name FROM companies WHERE id=?').get(company).name, 'Legado')
    assert.equal(db.prepare('SELECT timezone FROM company_settings WHERE company_id=?').get(company).timezone, 'America/Sao_Paulo')
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM company_memberships').get().total, 0,
      'legacy companies must not receive implicit memberships')
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM schema_migrations WHERE version=4').get().total, 1)
    assert.throws(() => db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)')
      .run(randomUUID(), user, 'owner', now), /FOREIGN KEY/)
    assert.throws(() => db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)')
      .run(company, user, 'superadmin', now), /CHECK constraint/)
    const add = db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,created_at) VALUES(?,?,?,?)')
    add.run(company, user, 'owner', now)
    assert.throws(() => add.run(company, user, 'owner', now), /UNIQUE constraint/)
    db.close()
    db = openDatabase(path)
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM schema_migrations WHERE version=4').get().total, 1)
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM company_memberships').get().total, 1)
  } finally {
    db?.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
