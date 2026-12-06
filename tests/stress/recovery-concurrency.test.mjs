/**
 * Disk-backed release gates, using SYNTHETIC records only.
 *
 * Covers encrypted WAL snapshot/recovery, referential integrity,
 * tamper/wrong-key rejection, and multi-process SQLite serialization.
 * Run separately with: npm run test:recovery
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { openDatabase } from '../../server/db.mjs'
import { createCompany, updateCompanyStatus } from '../../server/admin.mjs'
import { teamActor, createInvitation } from '../../server/team.mjs'
import { createEncryptedBackup, restoreEncryptedBackup, verifyEncryptedBackup } from '../../server/backup.mjs'
import { workspaceStatus } from '../../server/provisioning.mjs'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'planora-recovery-gate-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const dbPath = join(dir, 'source.sqlite')
  const db = openDatabase(dbPath)
  t.after(() => { if (db.isOpen) db.close() })
  const now = Date.now()
  const actor = { id: randomUUID() }
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'superadmin',?,?)")
    .run(actor.id, 'backup-admin@example.test', 'no-real-credentials', now, now)
  return { db, dbPath, dir, now, actor }
}
function verifyIntegrity(db) {
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
}
const workerPath = fileURLToPath(new URL('./recovery-worker.mjs', import.meta.url))
function worker(dbPath, actorId, mode, id, count = 0, key = '') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      workerPath, dbPath, actorId, mode, String(id), String(count), key,
    ], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code !== 0) return reject(new Error(
        'Writer ' + id + ' failed code=' + code + ' signal=' + signal + ': ' + stderr.slice(0, 1500)))
      try { resolve(JSON.parse(stdout.trim())) }
      catch (error) { reject(error) }
    })
  })
}

test('WAL on-disk encrypted backup preserves tenant, team, audit and idempotency graph', async t => {
  const { db, dbPath, dir, actor, now } = await fixture(t)
  const oneKey = randomUUID()
  const active = createCompany(db, actor, {
    name: 'Backup Bistrô', phone: '(17) 99999-1234', idempotencyKey: oneKey,
  })
  const inactive = createCompany(db, actor, { name: 'Backup Inativa' })
  assert.ok(active.company && inactive.company)
  const activeId = active.company.id, inactiveId = inactive.company.id
  assert.equal(updateCompanyStatus(db, actor, inactiveId, { status: 'inactive' }).company.status, 'inactive')
  const description = 'Perfil reservado do bistrô'
  const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGOs2NfDwMDAxMDAwMDAAAAVLgHGvYBZ9QAAAABJRU5ErkJggg=='
  assert.equal(updateCompanyStatus(db, actor, activeId, { description, logo }).changed, true)
  const memberId = randomUUID()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(memberId, 'owner-backup@example.test', 'not-a-real-hash', now, now)
  db.prepare("INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,'owner','owner',?)")
    .run(activeId, memberId, now)
  const admin = teamActor(db, actor, activeId, true)
  const invitation = createInvitation(db, admin, {
    email: 'invited-backup@example.test', role: 'manager',
  })
  assert.ok(invitation.invitation?.token)
  const notificationId = randomUUID()
  db.prepare(`INSERT INTO platform_notifications
    (id, recipient_id, event_key, category, title, body, created_at, read_at)
    VALUES (?, ?, ?, 'security', ?, ?, ?, ?)`)
    .run(notificationId, actor.id, 'backup-test-event', 'Aviso de teste', 'Conteúdo sintético', now, now)
  db.prepare(`INSERT INTO platform_notification_preferences
    (user_id, companies_enabled, team_enabled, billing_enabled, updated_at)
    VALUES (?, 0, 1, 0, ?)`)
    .run(actor.id, now)
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal')
  const originalCounts = {
    companies: db.prepare('SELECT COUNT(*) AS n FROM companies').get().n,
    audit: db.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n,
    member: db.prepare('SELECT COUNT(*) AS n FROM company_memberships').get().n,
    invites: db.prepare('SELECT COUNT(*) AS n FROM company_invitations').get().n,
  }
  const encrypted = join(dir, 'offsite', 'backup.planora')
  const target = join(dir, 'recovered.sqlite')
  const key = randomBytes(32)
  await createEncryptedBackup(dbPath, encrypted, key)
  assert.ok((await stat(encrypted)).size > 100)
  assert.deepEqual(await verifyEncryptedBackup(encrypted, key), { ok: true })
  const ciphertext = await readFile(encrypted)
  for (const secret of ['Backup Bistrô', 'owner-backup@example.test', 'invited-backup@example.test', description, logo]) {
    assert.equal(ciphertext.includes(Buffer.from(secret)), false, 'backup leaked ' + secret)
  }
  await restoreEncryptedBackup(encrypted, target, key)
  const restored = openDatabase(target)
  try {
    verifyIntegrity(restored)
    assert.deepEqual(restored.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(v => v.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26])
    const branding = restored.prepare('SELECT description, logo_data FROM company_branding WHERE company_id=?').get(activeId)
    assert.equal(branding.description, description)
    assert.equal(branding.logo_data, logo)
    assert.deepEqual(
      { ...restored.prepare('SELECT recipient_id, event_key, category, title, body, created_at, read_at FROM platform_notifications WHERE id=?').get(notificationId) },
      { recipient_id: actor.id, event_key: 'backup-test-event', category: 'security', title: 'Aviso de teste', body: 'Conteúdo sintético', created_at: now, read_at: now },
    )
    assert.deepEqual(
      { ...restored.prepare('SELECT companies_enabled, team_enabled, billing_enabled, updated_at FROM platform_notification_preferences WHERE user_id=?').get(actor.id) },
      { companies_enabled: 0, team_enabled: 1, billing_enabled: 0, updated_at: now },
    )
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM companies').get().n, originalCounts.companies)
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n, originalCounts.audit)
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM company_memberships').get().n, originalCounts.member)
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM company_invitations').get().n, originalCounts.invites)
    assert.equal(restored.prepare('SELECT status FROM companies WHERE id=?').get(inactiveId).status, 'inactive')
    assert.equal(restored.prepare('SELECT email FROM users WHERE id=?').get(memberId).email, 'owner-backup@example.test')
    assert.equal(workspaceStatus(restored, activeId).status, 'ready')
    assert.deepEqual(workspaceStatus(restored, activeId).counts, { categories: 0, tables: 0 })
    assert.equal(restored.prepare('SELECT permission FROM company_memberships WHERE company_id=? AND user_id=?').get(activeId, memberId).permission, 'owner')
    assert.equal(restored.prepare('SELECT tenant_role FROM company_invitations WHERE company_id=?').get(activeId).tenant_role, 'manager')
    const replay = createCompany(restored, actor, {
      name: 'Backup Bistrô', phone: '(17) 99999-1234', idempotencyKey: oneKey,
    })
    assert.equal(replay.replayed, true)
    assert.equal(replay.company.id, activeId)
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n, originalCounts.audit)
  } finally { restored.close() }
  // Restore is fail-closed: never overwrite existing verified data.
  await assert.rejects(restoreEncryptedBackup(encrypted, target, key))
})

test('encrypted backup rejects wrong key, tampering and refuses to create a restore', async t => {
  const { db, dbPath, dir, actor } = await fixture(t)
  createCompany(db, actor, { name: 'No Plaintext Export' })
  const key = randomBytes(32), encrypted = join(dir, 'safe.enc')
  await createEncryptedBackup(dbPath, encrypted, key)
  await assert.rejects(verifyEncryptedBackup(encrypted, randomBytes(32)))
  const wrongTarget = join(dir, 'wrong-key.sqlite')
  await assert.rejects(restoreEncryptedBackup(encrypted, wrongTarget, randomBytes(32)))
  await assert.rejects(stat(wrongTarget), { code: 'ENOENT' })
  const corrupted = join(dir, 'tampered.enc')
  const bytes = await readFile(encrypted)
  bytes[Math.floor(bytes.length / 2)] ^= 0x04
  await writeFile(corrupted, bytes)
  await assert.rejects(verifyEncryptedBackup(corrupted, key))
  const target = join(dir, 'corrupted-restore.sqlite')
  await assert.rejects(restoreEncryptedBackup(corrupted, target, key))
  await assert.rejects(stat(target), { code: 'ENOENT' })
})

test('4 independent SQLite processes serialize 100 new company provisionings without partial rows', async t => {
  const { db, dbPath, actor } = await fixture(t)
  const writers = 4, perWriter = 25
  const results = await Promise.all(Array.from({ length: writers },
    (_, i) => worker(dbPath, actor.id, 'bulk', i, perWriter)))
  assert.deepEqual(results.map(r => r.count), [25, 25, 25, 25])
  const count = db.prepare('SELECT COUNT(*) AS n FROM companies').get().n
  assert.equal(count, writers * perWriter)
  for (const table of ['company_settings', 'food_workspaces', 'company_provisioning']) {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, count, table)
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM company_provisioning WHERE status != 'ready' OR attempts != 1").get().n, 0)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM companies WHERE setup_status != 'ready'").get().n, 0)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_created'").get().n, count)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_workspace_provisioned'").get().n, count)
  verifyIntegrity(db)
})

test('8 independent processes replay one idempotency key with exactly one insert', async t => {
  const { db, dbPath, actor } = await fixture(t)
  const sharedKey = randomUUID()
  const outputs = await Promise.all(Array.from({ length: 8 },
    (_, i) => worker(dbPath, actor.id, 'replay', i, 0, sharedKey)))
  assert.equal(new Set(outputs.map(r => r.id)).size, 1)
  assert.equal(outputs.filter(r => r.replayed === false).length, 1)
  assert.equal(outputs.filter(r => r.replayed === true).length, 7)
  assert.ok(outputs.every(r => r.setupStatus === 'ready'))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM companies').get().n, 1)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_created'").get().n, 1)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_workspace_provisioned'").get().n, 1)
  verifyIntegrity(db)
})

