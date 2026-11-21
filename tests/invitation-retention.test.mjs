import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'
import { createApiServer } from '../server/app.mjs'
import { createInvitation, teamActor } from '../server/team.mjs'
import { pruneExpiredInvitations, pruneOldData } from '../server/store.mjs'

const DAY = 24 * 60 * 60 * 1000

function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const id = randomUUID()
  const now = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
    .run(id, 'admin@example.test', 'test-hash', 'superadmin', now, now)
  const companyId = createCompany(db, { id }, { name: 'Retention Test Company' }).company.id
  const actor = teamActor(db, { id }, companyId, true)
  const invite = email => {
    const result = createInvitation(db, actor, { email, role: 'cashier' })
    assert.ok(result.invitation)
    return email
  }
  const has = email => db.prepare('SELECT COUNT(*) AS n FROM company_invitations WHERE email=?')
    .get(email).n
  const expireAt = (email, timestamp) => db.prepare('UPDATE company_invitations SET expires_at=? WHERE email=?')
    .run(timestamp, email)
  return { db, now, invite, has, expireAt }
}

test('expired invitation retention purges only records older than 30 days after expiry', t => {
  const f = fixture(t)
  const old = f.invite('old@example.test')
  const recent = f.invite('recent@example.test')
  const valid = f.invite('valid@example.test')
  f.expireAt(old, f.now - 31 * DAY)
  f.expireAt(recent, f.now - 29 * DAY)
  assert.equal(pruneExpiredInvitations(f.db, f.now), 1)
  assert.equal(f.has(old), 0)
  assert.equal(f.has(recent), 1)
  assert.equal(f.has(valid), 1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM tenant_audit WHERE event='team.invited'").get().n, 3)
  assert.equal(pruneExpiredInvitations(f.db, f.now), 0)
})

test('new invites and routine authentication pruning both clean stale invitation records', t => {
  const f = fixture(t)
  const old = f.invite('stale@example.test')
  f.expireAt(old, f.now - 31 * DAY)
  f.invite('trigger@example.test')
  assert.equal(f.has(old), 0)
  const later = f.invite('later@example.test')
  f.expireAt(later, f.now - 31 * DAY)
  pruneOldData(f.db, f.now)
  assert.equal(f.has(later), 0)
  assert.equal(f.has('trigger@example.test'), 1)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM tenant_audit WHERE event='team.invited'").get().n, 3)
})

test('background maintenance enforces retention with no authentication traffic', async t => {
  const f = fixture(t)
  const old = f.invite('expired-in-service@example.test')
  f.expireAt(old, f.now - 31 * DAY)
  f.db.prepare('UPDATE platform_notifications SET created_at=?').run(f.now - 181 * DAY)
  const userId = f.db.prepare('SELECT id FROM users').get().id
  f.db.prepare(`INSERT INTO platform_notifications
    (id,recipient_id,event_key,category,title,body,created_at) VALUES(?,?,?,'team','Novo','Aviso recente',?)`)
    .run(randomUUID(), userId, 'fresh-test', f.now)

  t.mock.timers.enable({ apis: ['setInterval'] })
  const server = createApiServer({ db: f.db, config: { mode: 'test' } })
  try {
    assert.equal(f.has(old), 1)
    t.mock.timers.tick(15 * 60 * 1000)
    assert.equal(f.has(old), 0)
    assert.deepEqual(f.db.prepare('SELECT event_key FROM platform_notifications').all().map(row => row.event_key), ['fresh-test'])
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM tenant_audit WHERE event='team.invited'").get().n, 1)
  } finally { await new Promise(resolve => server.close(resolve)) }
})

