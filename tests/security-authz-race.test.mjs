import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { openDatabase } from '../server/db.mjs'
import { createCompany, updateCompanyStatus } from '../server/admin.mjs'
import { provisionWorkspace } from '../server/provisioning.mjs'
import { createInvitation, teamActor } from '../server/team.mjs'
import { createSession } from '../server/store.mjs'
import { createApiServer } from '../server/app.mjs'

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const id = randomUUID(), now = Date.now()
  db.prepare("INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,'superadmin','owner',?,?)")
    .run(id, 'race-admin@example.test', 'irrelevant-hash', now, now)
  const actor = { id }
  const company = createCompany(db, actor, { name: 'Empresa Inicial QA' }).company
  assert.ok(company)
  const downgrade = () => db.prepare("UPDATE users SET platform_role='viewer' WHERE id=?").run(id)
  const revoke = () => db.prepare("UPDATE users SET role='user',platform_role='viewer' WHERE id=?").run(id)
  return { db, id, actor, company, downgrade, revoke }
}

test('SEC-TOCTOU: company creation rejects a role revoked after HTTP authorization snapshot', t => {
  const f = fixture(t)
  f.revoke()
  const result = createCompany(f.db, f.actor, { name: 'Empresa Nao Autorizada' })
  assert.equal(result.error, 'ADMIN_READ_ONLY')
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM companies WHERE name='Empresa Nao Autorizada'").get().n, 0)
})

test('SEC-TOCTOU: company update rejects stale viewer authorization', t => {
  const f = fixture(t)
  f.downgrade()
  const result = updateCompanyStatus(f.db, f.actor, f.company.id, { name: 'Risco de Mutacao' })
  assert.equal(result.error, 'ADMIN_READ_ONLY')
  assert.equal(f.db.prepare('SELECT name FROM companies WHERE id=?').get(f.company.id).name, 'Empresa Inicial QA')
})

test('SEC-TOCTOU: provisioning rejects stale viewer authorization before side effects', t => {
  const f = fixture(t)
  f.downgrade()
  const result = provisionWorkspace(f.db, f.actor, f.company.id)
  assert.equal(result.error, 'ADMIN_READ_ONLY')
})

test('SEC-TOCTOU: tenant team mutation rejects stale downgraded platform viewer', t => {
  const f = fixture(t)
  const captured = teamActor(f.db, f.actor, f.company.id, true)
  assert.equal(captured.role, 'superadmin')
  f.downgrade()
  const result = createInvitation(f.db, captured, {
    email: 'should-not-exist@example.test', role: 'owner', phone: '+5516999999999',
  })
  assert.equal(result.error, 'TEAM_FORBIDDEN')
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM company_invitations WHERE email='should-not-exist@example.test'").get().n, 0)
})

test('SEC-TOCTOU: slow HTTP request must not create a company after role revocation', async t => {
  const f = fixture(t)
  const config = { mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '', whatsapp: { enabled: false } }
  const server = createApiServer({ db: f.db, config })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const cookie = 'planora_session=' + createSession(f.db, f.id)
  const body = JSON.stringify({ name: 'Empresa Que Nao Deveria Existir' })
  const req = httpRequest({ host: '127.0.0.1', port: server.address().port,
    path: '/api/admin/companies', method: 'POST',
    headers: { Origin: config.origin, Cookie: cookie, 'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body) } })
  const received = new Promise((resolve, reject) => {
    req.on('response', res => {
      let data = ''
      res.on('data', part => { data += part })
      res.on('end', () => resolve({ status: res.statusCode, body: data }))
    })
    req.on('error', reject)
  })
  req.write(body.slice(0, 1))
  await new Promise(resolve => setTimeout(resolve, 50))
  f.revoke()
  req.end(body.slice(1))
  const result = await received
  assert.equal(result.status, 403)
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM companies WHERE name='Empresa Que Nao Deveria Existir'").get().n, 0)
})

test('SEC-TOCTOU: a platform viewer cannot revoke tenant invitations through a stale actor', t => {
  const f = fixture(t)
  const actor = teamActor(f.db, f.actor, f.company.id, true)
  const { invitation } = createInvitation(f.db, actor, { email: 'invite-to-revoke@example.test', role: 'manager' })
  assert.ok(invitation)
  f.downgrade()
  // A viewer must not gain a write path through an actor captured previously.
  assert.equal(createInvitation(f.db, actor, { email: 'viewer@example.test', role: 'manager' }).error, 'TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_invitations WHERE company_id=? AND revoked_at IS NULL').get(f.company.id).n, 1)
})

test('SEC-MFA: company creation requires a still-enrolled Superadmin MFA in production', t => {
  const f = fixture(t)
  const result = createCompany(f.db, f.actor, { name: 'MFA Revogado' }, { mode: 'production' })
  assert.equal(result.error, 'ADMIN_READ_ONLY')
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM companies WHERE name='MFA Revogado'").get().n, 0)
})

test('SEC-MFA: company update rejects a stale MFA enrollment in production', t => {
  const f = fixture(t)
  const result = updateCompanyStatus(f.db, f.actor, f.company.id, { name: 'Alteracao Sem MFA' }, { mode: 'production' })
  assert.equal(result.error, 'ADMIN_READ_ONLY')
})

test('SEC-MFA: provisioning rejects a stale MFA enrollment in production', t => {
  const f = fixture(t)
  const result = provisionWorkspace(f.db, f.actor, f.company.id, { mode: 'production' })
  assert.equal(result.error, 'ADMIN_READ_ONLY')
})

test('SEC-MFA: stale platform team actors require MFA while changing membership', t => {
  const f = fixture(t)
  const actor = teamActor(f.db, { ...f.actor, requireMfa: true }, f.company.id, true)
  assert.ok(actor)
  const result = createInvitation(f.db, actor, { email: 'no-mfa-team@example.test', role: 'manager' })
  assert.equal(result.error, 'TEAM_FORBIDDEN')
})
