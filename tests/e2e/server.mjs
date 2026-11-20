import { unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { createApiServer } from '../../server/app.mjs'
import { openDatabase } from '../../server/db.mjs'
import { hashPassword } from '../../server/password.mjs'
import { readConfig } from '../../server/config.mjs'

const config = readConfig()
const db = openDatabase(config.databasePath)
const id = randomUUID()
const now = Date.now()
const email = 'playwright-admin@example.test'
const password = 'playwright-admin-password-123!'
const hash = await hashPassword(password)
db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,'superadmin')")
  .run(id, email, hash, now, now)
const teamMemberId = randomUUID()
db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,'user')")
  .run(teamMemberId, 'playwright-team-member@example.test', hash, now, now)
const invitedAdminId = randomUUID()
db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,'user')")
  .run(invitedAdminId,'playwright-invite-recipient@example.test',hash,now,now)
// Isolated Superadmin accounts for destructive security E2E. Never mutate the
// shared owner fixture, because tests run concurrently and on different pages.
for (const securityEmail of [
  'playwright-security-recovery@example.test',
  'playwright-security-logout@example.test',
]) {
  db.prepare("INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role,platform_role) " +
    "VALUES(?,?,?,?,?,'superadmin','viewer')")
    .run(randomUUID(),securityEmail,hash,now,now)
}
const server = createApiServer({ db, config })
server.listen(config.port, config.host)

async function stop() {
  await new Promise(resolve => server.close(resolve))
  db.close()
  await Promise.allSettled([
    unlink(config.databasePath), unlink(config.databasePath + '-wal'), unlink(config.databasePath + '-shm'),
  ])
}
process.once('SIGTERM', () => { void stop().then(() => process.exit(0)) })
process.once('SIGINT', () => { void stop().then(() => process.exit(0)) })
