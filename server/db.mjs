import { closeSync, constants, fchmodSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { initializeSchema } from './db-schema.mjs'

export { inTransaction } from './db-transaction.mjs'

export function openDatabase(filePath) {
  if (filePath !== ':memory:') {
    mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 })
    // SQLite otherwise creates a database (and WAL) with the process' umask,
    // often 0644. Set 0600 before SQLite can open it, and reject symlink paths.
    const fd = openSync(filePath, constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW, 0o600)
    try { fchmodSync(fd, 0o600) }
    finally { closeSync(fd) }

    // A database created with a permissive umask may already have world-readable
    // journal files. Closing/reopening SQLite does not fix their existing mode.
    // Restrict them *before* SQLite can read or reuse the files. Never follow
    // symlinks, including on the WAL/SHM/rollback-journal sidecars.
    for (const suffix of ['-wal', '-shm', '-journal']) {
      let sidecarFd
      try {
        sidecarFd = openSync(filePath + suffix, constants.O_RDWR | constants.O_NOFOLLOW)
      } catch (error) {
        if (error?.code === 'ENOENT') continue
        throw error
      }
      try { fchmodSync(sidecarFd, 0o600) }
      finally { closeSync(sidecarFd) }
    }
  }
  const db = new DatabaseSync(filePath)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF;')
  if (filePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;')
  initializeSchema(db)
  return db
}
