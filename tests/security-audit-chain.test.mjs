import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { audit, verifyAuthAuditChain, computeAuthAuditEntryHash, pruneOldData } from '../server/store.mjs'
import { createCompany, deleteCompany } from '../server/admin.mjs'

const PASSWORD = 'correct-horse-battery-test!'
const KEY = randomBytes(32)

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: KEY, trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(route, body, cookie, userAgent) {
    const headers = body === undefined ? {} : { origin: config.origin, 'content-type': 'application/json' }
    if (cookie) headers.cookie = cookie
    if (userAgent) headers['user-agent'] = userAgent
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, payload: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  return { db, config, request }
}

async function insertUser(db, email, role = 'superadmin') {
  const id = randomUUID(), now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role,platform_role) VALUES (?,?,?,?,?,?,?)')
    .run(id, email, await hashPassword(PASSWORD), now, now, role, 'owner')
  return { id, email }
}

test('audit rows record IP, user-agent and details, and the chain verifies', async t => {
  const { db, request } = await fixture(t)
  const user = await insertUser(db, 'audit@example.com')
  const login = await request('/api/auth/login', { email: user.email, password: PASSWORD }, undefined, 'TestAgent/1.0')
  assert.equal(login.status, 200)
  const row = db.prepare("SELECT * FROM auth_audit WHERE event = 'auth.login_success'").get()
  assert.equal(row.ip_address, '127.0.0.1')
  assert.equal(row.user_agent, 'TestAgent/1.0')
  assert.ok(row.prev_hash === null) // first row in a fresh chain
  assert.match(row.entry_hash, /^[a-f0-9]{64}$/)
  const result = verifyAuthAuditChain(db)
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.checked, 1)
  assert.equal(result.anchors, 0)
})

test('tampering with an audit event is detected', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const userId = randomUUID()
  audit(db, 'auth.login_success', userId)
  audit(db, 'auth.password_changed', userId)
  audit(db, 'auth.mfa_enabled', userId)
  const middle = db.prepare("SELECT id FROM auth_audit WHERE event = 'auth.password_changed'").get()
  db.prepare("UPDATE auth_audit SET event = 'auth.login_success' WHERE id = ?").run(middle.id)
  const result = verifyAuthAuditChain(db)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => error.id === middle.id && error.error === 'TAMPERED'))
})

test('deleting a middle row breaks the chain', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const userId = randomUUID()
  audit(db, 'auth.login_success', userId)
  audit(db, 'auth.password_changed', userId)
  audit(db, 'auth.mfa_enabled', userId)
  const middle = db.prepare("SELECT id FROM auth_audit WHERE event = 'auth.password_changed'").get()
  db.prepare('DELETE FROM auth_audit WHERE id = ?').run(middle.id)
  const result = verifyAuthAuditChain(db)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some(error => error.error === 'BROKEN_LINK'))
})

test('legacy pre-v25 rows without hashes act as anchors', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const userId = randomUUID()
  const now = Date.now()
  // Rows written before v25 have no hash columns filled.
  for (const [offset, event] of [[0, 'auth.login_success'], [1, 'auth.password_changed']]) {
    db.prepare('INSERT INTO auth_audit (id, user_id, event, created_at) VALUES (?, ?, ?, ?)')
      .run(randomUUID(), userId, event, now + offset)
  }
  audit(db, 'auth.mfa_enabled', userId)
  audit(db, 'auth.sessions_revoked', userId)
  const result = verifyAuthAuditChain(db)
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.equal(result.anchors, 2)
  assert.equal(result.checked, 2)
})

test('pruning re-anchors the first retained row so the chain stays valid', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const userId = randomUUID()
  const now = Date.now()
  const old = now - 100 * 24 * 60 * 60 * 1000
  // Three chained rows older than the 90-day retention, then one recent row.
  let prevHash = null
  for (const [offset, event] of [[0, 'auth.login_success'], [1, 'auth.password_changed'], [2, 'auth.mfa_enabled']]) {
    const id = randomUUID(), createdAt = old + offset
    const entryHash = computeAuthAuditEntryHash({ id, userId, event, createdAt, ip: null, userAgent: null, details: null, prevHash })
    db.prepare('INSERT INTO auth_audit (id, user_id, event, created_at, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, event, createdAt, prevHash, entryHash)
    prevHash = entryHash
  }
  audit(db, 'auth.sessions_revoked', userId)
  assert.equal(verifyAuthAuditChain(db).ok, true)
  pruneOldData(db, now)
  const remaining = db.prepare('SELECT * FROM auth_audit ORDER BY rowid').all()
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].event, 'auth.sessions_revoked')
  assert.equal(remaining[0].prev_hash, null)
  assert.equal(verifyAuthAuditChain(db).ok, true)
})

test('deleteCompany retains tenant_audit with the original company id', async t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const admin = await insertUser(db, 'admin-audit@example.com')
  const created = createCompany(db, { id: admin.id, role: 'superadmin' }, { name: 'Pizzaria Auditoria' })
  assert.ok(!created.error, JSON.stringify(created))
  const id = created.company.id
  db.prepare('INSERT INTO tenant_audit(id,company_id,actor_id,event,created_at) VALUES(?,?,?,?,?)')
    .run(randomUUID(), id, admin.id, 'test.event', Date.now())
  // deleteCompany requires an inactive company.
  const updated = db.prepare("UPDATE companies SET status = 'inactive' WHERE id = ?").run(id)
  assert.equal(updated.changes, 1)
  const deleted = deleteCompany(db, { id: admin.id, role: 'superadmin' }, id, { confirmName: 'Pizzaria Auditoria' })
  assert.equal(deleted.deleted, true, JSON.stringify(deleted))
  assert.equal(db.prepare('SELECT 1 FROM companies WHERE id = ?').get(id), undefined)
  const retained = db.prepare('SELECT * FROM tenant_audit WHERE company_id_retained = ?').get(id)
  assert.ok(retained, 'tenant_audit row must survive company deletion')
  assert.equal(retained.company_id, null)
  assert.equal(retained.company_id_retained, id)
  assert.equal(retained.event, 'test.event')
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id = ? AND event = 'admin.company_deleted'").get(id).n, 1)
})
