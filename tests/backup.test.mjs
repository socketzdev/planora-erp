import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'
import { createEncryptedBackup, restoreEncryptedBackup, verifyEncryptedBackup } from '../server/backup.mjs'

test('WAL SQLite backup is encrypted, verifies and restores without overwriting', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-backup-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  const source = join(directory, 'live.sqlite')
  const backupPath = join(directory, 'safe', 'backup.encrypted')
  const restoredPath = join(directory, 'restored.sqlite')
  const key = randomBytes(32)
  const db = openDatabase(source)
  t.after(() => db.close())
  const id = randomUUID(), timestamp = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES (?,?,?,?,?)')
    .run(id, 'backup@example.com', 'test-only-password-hash', timestamp, timestamp)
  const original = db.prepare('SELECT COUNT(*) AS n FROM users').get().n
  await createEncryptedBackup(source, backupPath, key)
  assert.ok((await stat(backupPath)).size > 150)
  const ciphertext = await readFile(backupPath)
  assert.equal(ciphertext.includes(Buffer.from('backup@example.com')), false)
  assert.deepEqual(await verifyEncryptedBackup(backupPath, key), { ok: true })
  await assert.rejects(verifyEncryptedBackup(backupPath, randomBytes(32)))
  await restoreEncryptedBackup(backupPath, restoredPath, key)
  const restored = openDatabase(restoredPath)
  try {
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM users').get().n, original)
    assert.equal(restored.prepare('SELECT email FROM users WHERE id = ?').get(id).email, 'backup@example.com')
  } finally {
    restored.close()
  }
  await assert.rejects(restoreEncryptedBackup(backupPath, restoredPath, key))
})

test('backup and restore never overwrite an existing file or follow a destination symlink', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'planora-exclusive-write-'))
  t.after(async () => rm(directory, { recursive: true, force: true }))
  const source = join(directory, 'source.sqlite')
  const backupPath = join(directory, 'safe.planora')
  const target = join(directory, 'sentinel.txt')
  const linkedPath = join(directory, 'linked.planora')
  const key = randomBytes(32)
  const db = openDatabase(source)
  db.close()
  await createEncryptedBackup(source, backupPath, key)
  await writeFile(target, 'sentinel-unchanged')
  await symlink(target, linkedPath)
  await assert.rejects(createEncryptedBackup(source, linkedPath, key), { code: 'EEXIST' })
  assert.equal(await readFile(target, 'utf8'), 'sentinel-unchanged')
  await assert.rejects(restoreEncryptedBackup(backupPath, linkedPath, key), { code: 'EEXIST' })
  assert.equal(await readFile(target, 'utf8'), 'sentinel-unchanged')
  await assert.rejects(createEncryptedBackup(source, backupPath, key), { code: 'EEXIST' })
  await assert.rejects(restoreEncryptedBackup(backupPath, backupPath, key), { code: 'EEXIST' })
  assert.deepEqual(await verifyEncryptedBackup(backupPath, key), { ok: true })
})
