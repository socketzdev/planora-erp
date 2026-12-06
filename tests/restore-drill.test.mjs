import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'
import { createEncryptedBackup } from '../server/backup.mjs'
import { findNewestBackup, runRestoreDrill } from '../scripts/restore-drill.mjs'

async function makeBackup(t) {
  const directory = await mkdtemp(join(tmpdir(), 'planora-drill-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  const livePath = join(directory, 'live.sqlite')
  const backupDirectory = join(directory, 'backups')
  const key = randomBytes(32)
  const db = openDatabase(livePath)
  const userId = randomUUID()
  const companyId = randomUUID()
  const stamp = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES (?,?,?,?,?)')
    .run(userId, 'drill@example.com', 'test-only-password-hash', stamp, stamp)
  db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES (?,?,?,?,?)')
    .run(companyId, 'Restaurante Drill', 'restaurante-drill', stamp, userId)
  db.close()
  const backupPath = join(backupDirectory, 'planora-2026-12-06-drill.encrypted')
  await createEncryptedBackup(livePath, backupPath, key)
  return { directory, livePath, backupDirectory, backupPath, key }
}

test('restore drill passes on a fresh backup and reports schema, counts and age', async t => {
  const { livePath, backupDirectory, key } = await makeBackup(t)
  const report = await runRestoreDrill({ backupDirectory, key, databasePath: livePath })
  assert.equal(report.ok, true)
  assert.equal(report.drill, 'PASS')
  assert.equal(report.schema_version, 26)
  assert.equal(report.users, 1)
  assert.equal(report.companies, 1)
  assert.equal(report.foreign_key_violations, 0)
  assert.equal(report.integrity, 'ok')
  assert.match(report.backup, /^planora-.*\.encrypted$/)
  assert.ok(report.backup_age_ms >= 0 && report.backup_age_ms < 60_000)
})

test('restore drill fails when no backup exists', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-drill-empty-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  await assert.rejects(
    runRestoreDrill({ backupDirectory: join(directory, 'backups'), key: randomBytes(32), databasePath: join(directory, 'live.sqlite') }),
    /Nenhum backup/)
  assert.equal(await findNewestBackup(join(directory, 'backups')), null)
})

test('restore drill never touches the live database and leaves no temp copy behind', async t => {
  const { livePath, backupDirectory, key } = await makeBackup(t)
  const before = await readdir(tmpdir())
  const beforeDrills = before.filter(name => name.startsWith('planora-restore-drill-'))
  const hashBefore = createHash('sha256').update(await readFile(livePath)).digest('hex')
  const report = await runRestoreDrill({ backupDirectory, key, databasePath: livePath })
  assert.equal(report.ok, true)
  const hashAfter = createHash('sha256').update(await readFile(livePath)).digest('hex')
  assert.equal(hashAfter, hashBefore)
  const after = await readdir(tmpdir())
  assert.deepEqual(after.filter(name => name.startsWith('planora-restore-drill-')), beforeDrills)
  const db = openDatabase(livePath)
  try {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM companies').get().n, 1)
  } finally {
    db.close()
  }
})
