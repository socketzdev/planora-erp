import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'
import { createCompany, listCompanyActivity, adminOverview } from '../server/admin.mjs'
import { workspaceStatus } from '../server/provisioning.mjs'
import { createEncryptedBackup, verifyEncryptedBackup, restoreEncryptedBackup } from '../server/backup.mjs'

const processCount = 4
const companiesPerProcess = 60

function insertAdmin(db, email = 'restore-admin@example.test') {
  const id = randomUUID()
  const now = Date.now()
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'superadmin',?,?)")
    .run(id, email, 'test-only-noncredential', now, now)
  return { id }
}
function childWrite(filePath, id, count) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath,
      [new URL('./persistence-worker.mjs', import.meta.url).pathname, filePath, id, String(count)],
      { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    child.stdout.on('data', data => { out += data.toString() })
    child.stderr.on('data', data => { err += data.toString() })
    child.once('error', reject)
    child.once('close', code => {
      if (code !== 0) return reject(new Error('worker exit=' + code + ' ' + err.slice(-800)))
      try {
        const result = JSON.parse(out.trim())
        assert.equal(result.created, count)
        resolve(result)
      } catch (error) { reject(error) }
    })
  })
}

test('real file WAL + four independent writers + audited provisioned companies survive encrypted backup and restore', { timeout: 120_000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-persistent-drill-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const source = join(directory, 'tenant-live.sqlite')
  const encrypted = join(directory, 'backup.planora')
  const target = join(directory, 'recovered.sqlite')
  const key = randomBytes(32)
  const db = openDatabase(source)
  const actor = insertAdmin(db)
  const first = createCompany(db, actor, { name: 'Restored Foundation', idempotencyKey: randomUUID() })
  assert.equal(first.company.setupStatus, 'ready')
  db.close()

  const workers = await Promise.all(
    Array.from({ length: processCount }, (_, i) => childWrite(source, actor.id, companiesPerProcess))
  )
  assert.equal(workers.reduce((sum, value) => sum + value.created, 0), processCount * companiesPerProcess)

  const live = openDatabase(source)
  const expected = 1 + processCount * companiesPerProcess
  const total = live.prepare('SELECT COUNT(*) AS n FROM companies').get().n
  assert.equal(total, expected)
  assert.equal(live.prepare('SELECT COUNT(*) AS n FROM food_workspaces').get().n, expected)
  assert.equal(live.prepare("SELECT COUNT(*) AS n FROM company_provisioning WHERE status='ready'").get().n, expected)
  assert.equal(live.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_created'").get().n, expected)
  assert.equal(live.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE event='admin.company_workspace_provisioned'").get().n, expected)
  assert.equal(live.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  assert.deepEqual(live.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(adminOverview(live).summary.totalCompanies, expected)
  const history = listCompanyActivity(live, first.company.id, new URLSearchParams('page=1&limit=5'))
  assert.equal(history.total, 2)
  const livePage = live.prepare("SELECT id FROM companies ORDER BY id LIMIT 5").all().map(row => row.id)
  live.close()

  await createEncryptedBackup(source, encrypted, key)
  assert.ok((await stat(encrypted)).size > 512)
  const ciphertext = await readFile(encrypted)
  assert.equal(ciphertext.includes(Buffer.from('Restored Foundation')), false)
  assert.deepEqual(await verifyEncryptedBackup(encrypted, key), { ok: true })
  await assert.rejects(verifyEncryptedBackup(encrypted, randomBytes(32)), /auth|decrypt|unable|Unsupported/i)
  await restoreEncryptedBackup(encrypted, target, key)
  const restored = openDatabase(target)
  try {
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM companies').get().n, expected)
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM food_workspaces').get().n, expected)
    assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(restored.prepare("SELECT id FROM companies ORDER BY id LIMIT 5").all().map(row => row.id), livePage)
    assert.equal(workspaceStatus(restored, first.company.id).status, 'ready')
    assert.deepEqual(workspaceStatus(restored, first.company.id).counts, { categories: 0, tables: 0 })
    assert.equal(listCompanyActivity(restored, first.company.id, new URLSearchParams('page=1&limit=5')).total, 2)
    assert.deepEqual(restored.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(r => r.version),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26])
  } finally { restored.close() }
  await assert.rejects(restoreEncryptedBackup(encrypted, target, key), /exist|EEXIST/i)

  // Mutating the authenticated ciphertext must fail closed and must not create the destination.
  const altered = Buffer.from(ciphertext)
  altered[Math.floor(altered.length / 2)] ^= 1
  const tamperedPath = join(directory, 'tampered.planora')
  const untouched = join(directory, 'should-not-exist.sqlite')
  await writeFile(tamperedPath, altered)
  await assert.rejects(restoreEncryptedBackup(tamperedPath, untouched, key))
  await assert.rejects(access(untouched))
})

test('backup rejects unsafe targets, and overlapping idempotency keys keep a single company', { timeout: 60_000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'planora-drill-failclosed-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const source = join(dir, 'source.sqlite')
  const db = openDatabase(source)
  const actor = insertAdmin(db)
  const key = randomUUID()
  const payload = { name: 'Idempotent Restore', idempotencyKey: key }
  const first = createCompany(db, actor, payload)
  const replay = createCompany(db, actor, payload)
  assert.equal(replay.replayed, true)
  assert.equal(replay.company.id, first.company.id)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE entity_id=?").get(first.company.id).n, 2)
  db.close()
  await assert.rejects(createEncryptedBackup(source, source, randomBytes(32)), /destination cannot be the live database/)
  await assert.rejects(createEncryptedBackup(source, join(dir, 'short-key'), Buffer.alloc(12)), /exactly 32/)
})

