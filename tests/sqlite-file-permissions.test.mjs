import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, lstatSync, mkdtempSync, rmSync, symlinkSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/db.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'planora-db-access-'))
  chmodSync(dir, 0o755)
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, dbPath: join(dir, 'data.sqlite') }
}

test('SEC-FS: SQLite database, WAL and SHM must not be readable by other users', t => {
  const { dbPath } = fixture(t)
  const db = openDatabase(dbPath)
  try {
    db.prepare('INSERT INTO login_limits(bucket_hash,failures,window_start,blocked_until) VALUES(?,?,?,?)')
      .run('probe', 1, Date.now(), 0)
    for (const file of [dbPath, dbPath + '-wal', dbPath + '-shm']) {
      const permissions = statSync(file).mode & 0o777
      assert.equal(permissions & 0o077, 0, file + ' must be owner-only; got ' + permissions.toString(8))
    }
  } finally { db.close() }
})

test('SEC-FS: reopening an overly permissive legacy database repairs its file mode', t => {
  const { dbPath } = fixture(t)
  const initial = openDatabase(dbPath)
  initial.close()
  chmodSync(dbPath, 0o644)
  const db = openDatabase(dbPath)
  try {
    assert.equal(statSync(dbPath).mode & 0o077, 0)
  } finally { db.close() }
})

test('SEC-FS: configured database path must reject symbolic-link targets', t => {
  const { dir } = fixture(t)
  const target = join(dir, 'target.sqlite')
  const first = openDatabase(target)
  first.close()
  const link = join(dir, 'link.sqlite')
  symlinkSync(target, link)
  assert.equal(lstatSync(link).isSymbolicLink(), true)
  assert.throws(() => openDatabase(link), /ELOOP|symbolic|symlink|link/i)
})
