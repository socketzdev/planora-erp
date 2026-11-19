import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../../server/app.mjs'
import { openDatabase } from '../../server/db.mjs'
import { createCompany } from '../../server/admin.mjs'
import { hashPassword } from '../../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode } from '../../server/mfa.mjs'

// Run HTTP with production semantics without deploying a server or sending real credentials.
// Never re-enable invitation-only signup in production: possession of a link is not identity verification.
test('production invite signup fails closed while authenticated pre-created account remains eligible', async t => {
  const db = openDatabase(':memory:')
  const password = 'long-test-password-only-123!'
  const now = Date.now()
  const adminId = randomUUID()
  const memberId = randomUUID()
  const adminHash = await hashPassword(password)
  const insert = db.prepare(
    'INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)'
  )
  insert.run(adminId, 'admin@example.test', adminHash, 'superadmin', now, now)
  insert.run(memberId, 'member@example.test', adminHash, 'user', now, now)
  const companyId = createCompany(db, { id: adminId }, { name: 'QA Production Identity' }).company.id
  const config = {
    mode: 'production',
    origin: 'https://planora.example.test',
    encryptionKey: randomBytes(32),
    trustedProxyIp: '',
  }
  // Production Superadmins must have their authenticator configured before
  // they can manage tenant invitations. Exercise the actual MFA login path.
  const adminSecret = createTotpSecret()
  db.prepare('UPDATE users SET mfa_secret_cipher=? WHERE id=?')
    .run(encryptSecret(adminSecret, config.encryptionKey), adminId)
  const server = createApiServer({ db, config })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port
  async function post(path, body, cookie, origin = config.origin) {
    const headers = { Origin: origin, 'Content-Type': 'application/json' }
    if (cookie) headers.Cookie = cookie
    const response = await fetch(base + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'manual',
    })
    return {
      status: response.status,
      body: await response.json().catch(() => null),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    }
  }
  const admin = await post('/api/auth/login', { email: 'admin@example.test', password,
    code: generateTotpCode(adminSecret, Math.floor(Date.now() / 30_000)) })
  assert.equal(admin.status, 200)
  const member = await post('/api/auth/login', { email: 'member@example.test', password })
  assert.equal(member.status, 200)
  assert.match(admin.cookie, /^__Host-planora_session=/)

  const teamEndpoint = '/api/admin/companies/' + companyId + '/team'
  const newInvite = await post(teamEndpoint, { email: 'new@example.test', role: 'owner' }, admin.cookie)
  assert.equal(newInvite.status, 201)
  const token = newInvite.body.invitation.token

  const preview = await post('/api/team/invitations/preview', { token })
  assert.equal(preview.status, 200)
  assert.equal(preview.body.invitation.selfRegistrationAllowed, false)
  const before = db.prepare('SELECT COUNT(*) AS n FROM users').get().n
  const blocked = await post('/api/team/invitations/accept', { token, password })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.body.code, 'INVITE_IDENTITY_VERIFICATION_REQUIRED')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, before)
  assert.equal(db.prepare('SELECT consumed_at FROM company_invitations WHERE email=?')
    .get('new@example.test').consumed_at, null)
  // An attacker cannot bypass this with an arbitrary authenticated session.
  const mismatched = await post('/api/team/invitations/accept', { token }, member.cookie)
  assert.equal(mismatched.status, 409)

  // A pre-created account still requires authenticated session + exact invitation email.
  const existing = await post(teamEndpoint, { email: 'member@example.test', role: 'cashier' }, admin.cookie)
  assert.equal(existing.status, 201)
  const accepted = await post('/api/team/invitations/accept', {
    token: existing.body.invitation.token,
  }, member.cookie)
  assert.equal(accepted.status, 201)
  assert.equal(accepted.body.membership.email, 'member@example.test')
  assert.equal(accepted.body.membership.registered, false)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE user_id=? AND company_id=?')
    .get(memberId, companyId).n, 1)

  // Rejected forged Origin must never consume the pending invite.
  const forged = await post('/api/team/invitations/accept', { token }, member.cookie, 'https://evil.test')
  assert.equal(forged.status, 403)
  assert.equal(db.prepare('SELECT consumed_at FROM company_invitations WHERE email=?')
    .get('new@example.test').consumed_at, null)
})
