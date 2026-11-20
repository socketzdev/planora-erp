import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { openDatabase } from '../server/db.mjs'
import { createSession, revokeAllSessions, sessionIsActive } from '../server/store.mjs'
import { createCompany } from '../server/admin.mjs'
import { createApiServer } from '../server/app.mjs'
import { teamActor, createInvitation, acceptInvitation } from '../server/team.mjs'
import { grantPlatformAdmin } from '../server/platform-team.mjs'
import { createPlatformInvitation, acceptPlatformInvitation } from '../server/platform-invitations.mjs'

function fixture(t) {
  const db = openDatabase(':memory:')
  const now = Date.now(), owner = randomUUID(), recipient = randomUUID()
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(owner, 'revocation-owner@example.test', 'dummy', 'superadmin', 'owner', now, now)
  insert.run(recipient, 'revocation-recipient@example.test', 'dummy', 'user', 'viewer', now, now)
  t.after(() => db.close())
  const config = { mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '', whatsapp: { enabled: false } }
  return { db, owner, recipient, config }
}

async function runRevokedSlowMutation(t, kind) {
  const f = fixture(t)
  const company = createCompany(f.db, { id: f.owner }, { name: 'Empresa da auditoria' }).company
  if (kind === 'tenant') {
    f.db.prepare("INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,'owner','owner',?)")
      .run(company.id, f.owner, Date.now())
  }
  const cases = {
    create: { path: '/api/admin/companies', method: 'POST', body: { name: 'Criada apos logout global' } },
    update: { path: '/api/admin/companies/' + company.id, method: 'PATCH', body: { name: 'Alterada apos logout global' } },
    provision: { path: '/api/admin/companies/' + company.id + '/provision', method: 'POST', body: {} },
    team: { path: '/api/admin/companies/' + company.id + '/team', method: 'POST', body: { email: 'revoked-invite@example.test', role: 'manager' } },
    tenant: { path: '/api/tenants/' + company.id + '/settings', method: 'PATCH', body: { timezone: 'America/Manaus' } },
  }
  const x = cases[kind]
  const server = createApiServer({ config: f.config, db: f.db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const token = createSession(f.db, f.owner)
  const body = JSON.stringify(x.body)
  const req = httpRequest({
    host: '127.0.0.1', port: server.address().port, path: x.path, method: x.method,
    headers: {
      Origin: f.config.origin, Cookie: 'planora_session=' + token,
      'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
    },
  })
  const received = new Promise((resolve, reject) => {
    req.on('response', res => {
      let text = ''
      res.on('data', part => { text += part })
      res.on('end', () => resolve({ status: res.statusCode, text }))
    })
    req.on('error', reject)
  })
  req.write(body.slice(0, 1))
  await new Promise(resolve => setTimeout(resolve, 75))
  revokeAllSessions(f.db, f.owner)
  assert.equal(sessionIsActive(f.db, token, f.owner), false)
  req.end(body.slice(1))
  const result = await received
  assert.equal(result.status, 401, kind + ': revoked session was still accepted: ' + result.text)
  if (kind === 'create') assert.equal(
    f.db.prepare('SELECT COUNT(*) AS n FROM companies WHERE name=?').get(x.body.name).n, 0)
  if (kind === 'update') assert.equal(
    f.db.prepare('SELECT name FROM companies WHERE id=?').get(company.id).name, 'Empresa da auditoria')
  if (kind === 'team') assert.equal(
    f.db.prepare('SELECT COUNT(*) AS n FROM company_invitations WHERE email=?').get(x.body.email).n, 0)
  if (kind === 'tenant') assert.equal(
    f.db.prepare('SELECT timezone FROM company_settings WHERE company_id=?').get(company.id).timezone, 'America/Sao_Paulo')
}

for (const kind of ['create', 'update', 'provision', 'team', 'tenant']) {
  test('SEC-SESSION: HTTP ' + kind + ' rejects sessions revoked during slow body', async t =>
    runRevokedSlowMutation(t, kind))
}

test('SEC-SESSION: revoked platform owner cannot grant administrative privileges', t => {
  const f = fixture(t)
  const token = createSession(f.db, f.owner)
  revokeAllSessions(f.db, f.owner)
  const result = grantPlatformAdmin(f.db, f.owner, 'revocation-recipient@example.test', 'admin', f.config, token)
  assert.equal(result.error, 'UNAUTHENTICATED')
  assert.equal(f.db.prepare('SELECT role FROM users WHERE id=?').get(f.recipient).role, 'user')
})

test('SEC-SESSION: revoked platform owner cannot create administrative invitations', t => {
  const f = fixture(t)
  const token = createSession(f.db, f.owner)
  revokeAllSessions(f.db, f.owner)
  const result = createPlatformInvitation(f.db, f.owner,
    { email: 'revocation-recipient@example.test', role: 'viewer' }, f.config, token)
  assert.equal(result.error, 'UNAUTHENTICATED')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM platform_admin_invitations').get().n, 0)
})

test('SEC-SESSION: revoked tenant recipient cannot accept invitation', t => {
  const f = fixture(t)
  const company = createCompany(f.db, { id: f.owner }, { name: 'Convite da auditoria' }).company
  const actor = teamActor(f.db, { id: f.owner }, company.id, true)
  const { invitation } = createInvitation(f.db, actor, { email: 'revocation-recipient@example.test', role: 'manager' })
  assert.ok(invitation?.token)
  const token = createSession(f.db, f.recipient)
  revokeAllSessions(f.db, f.recipient)
  const result = acceptInvitation(f.db, invitation.token,
    { id: f.recipient, sessionToken: token }, null, { config: f.config })
  assert.equal(result.error, 'UNAUTHENTICATED')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE company_id=? AND user_id=?').get(company.id, f.recipient).n, 0)
})

test('SEC-SESSION: revoked platform recipient cannot accept privileged invitation', t => {
  const f = fixture(t)
  const { invitation } = createPlatformInvitation(f.db, f.owner,
    { email: 'revocation-recipient@example.test', role: 'admin' }, f.config)
  assert.ok(invitation?.token)
  const token = createSession(f.db, f.recipient)
  revokeAllSessions(f.db, f.recipient)
  const result = acceptPlatformInvitation(f.db, invitation.token,
    { id: f.recipient, sessionToken: token }, null, f.config)
  assert.equal(result.error, 'UNAUTHENTICATED')
  assert.equal(f.db.prepare('SELECT role FROM users WHERE id=?').get(f.recipient).role, 'user')
})
