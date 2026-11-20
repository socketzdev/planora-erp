import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { grantPlatformAdmin, setPlatformAdminRole, revokePlatformAdmin } from '../server/platform-team.mjs'
import { createPlatformInvitation, revokePlatformInvitation } from '../server/platform-invitations.mjs'

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const now = Date.now(), owner = randomUUID(), target = randomUUID(), admin = randomUUID()
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(owner, 'owner-mfa@example.test', 'unused', 'superadmin', 'owner', now, now)
  insert.run(target, 'target-mfa@example.test', 'unused', 'user', 'viewer', now, now)
  insert.run(admin, 'admin-mfa@example.test', 'unused', 'superadmin', 'admin', now, now)
  const config = { mode: 'production', encryptionKey: randomBytes(32), whatsapp: { enabled: false } }
  return { db, owner, target, admin, config }
}

test('SEC-PLATFORM-MFA: grant is denied after owner loses MFA', t => {
  const f = fixture(t)
  const result = grantPlatformAdmin(f.db, f.owner, 'target-mfa@example.test', 'viewer', f.config)
  assert.equal(result.error, 'PLATFORM_TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT role FROM users WHERE id=?').get(f.target).role, 'user')
})

test('SEC-PLATFORM-MFA: role reassignment is denied after owner loses MFA', t => {
  const f = fixture(t)
  const result = setPlatformAdminRole(f.db, f.owner, f.admin, 'owner', f.config)
  assert.equal(result.error, 'PLATFORM_TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT platform_role FROM users WHERE id=?').get(f.admin).platform_role, 'admin')
})

test('SEC-PLATFORM-MFA: revocation is denied after owner loses MFA', t => {
  const f = fixture(t)
  const result = revokePlatformAdmin(f.db, f.owner, f.admin, f.config)
  assert.equal(result.error, 'PLATFORM_TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT role FROM users WHERE id=?').get(f.admin).role, 'superadmin')
})

test('SEC-PLATFORM-MFA: invite creation is denied after owner loses MFA', t => {
  const f = fixture(t)
  const result = createPlatformInvitation(f.db, f.owner,
    { email: 'target-mfa@example.test', role: 'viewer' }, f.config)
  assert.equal(result.error, 'PLATFORM_TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM platform_admin_invitations').get().n, 0)
})

test('SEC-PLATFORM-MFA: invite revocation is denied after owner loses MFA', t => {
  const f = fixture(t)
  const created = createPlatformInvitation(f.db, f.owner,
    { email: 'target-mfa@example.test', role: 'viewer' }, { ...f.config, mode: 'test' })
  assert.ok(created.invitation)
  const hash = dbTokenHash(created.invitation.token)
  const result = revokePlatformInvitation(f.db, f.owner, hash, f.config)
  assert.equal(result.error, 'PLATFORM_TEAM_FORBIDDEN')
  assert.equal(f.db.prepare('SELECT revoked_at FROM platform_admin_invitations WHERE token_hash=?').get(hash).revoked_at, null)
})

function dbTokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}
