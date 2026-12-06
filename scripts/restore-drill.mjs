// Restore drill: restores the newest encrypted backup into a segregated,
// 0700 temporary directory and validates it there. The live database is
// never opened for writing and never overwritten; the drill directory is
// removed afterwards. Run with `npm run backup:drill`.
//
// The drill honours TMPDIR: on hosts where /tmp is a small tmpfs (512 MB),
// point TMPDIR at a persistent directory so the drill is not limited by it.
import { chmod, mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { loadLocalEnv, readConfig } from '../server/config.mjs'
import { readBackupKey, restoreEncryptedBackup } from '../server/backup.mjs'

export async function findNewestBackup(directory) {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  let newest = null
  for (const entry of entries) {
    if (!entry.isFile() || !/^planora-.*\.encrypted$/.test(entry.name)) continue
    const path = join(directory, entry.name)
    const mtimeMs = (await stat(path)).mtimeMs
    if (!newest || mtimeMs > newest.mtimeMs) newest = { name: entry.name, path, mtimeMs }
  }
  return newest
}

export async function runRestoreDrill({ backupDirectory, key, databasePath }) {
  const newest = await findNewestBackup(backupDirectory)
  if (!newest) throw new Error('Nenhum backup encontrado em ' + backupDirectory + '. Rode npm run backup:create primeiro.')
  const workDir = await mkdtemp(join(tmpdir(), 'planora-restore-drill-'))
  await chmod(workDir, 0o700)
  const restoredPath = join(workDir, 'restored.sqlite')
  if (databasePath && resolve(restoredPath) === resolve(databasePath)) {
    throw new Error('O drill nunca restaura sobre o banco configurado.')
  }
  const backupAgeMs = Date.now() - newest.mtimeMs
  try {
    await restoreEncryptedBackup(newest.path, restoredPath, key)
    const db = new DatabaseSync(restoredPath, { readOnly: true })
    try {
      const integrity = db.prepare('PRAGMA integrity_check').get()
      const integrityOk = Object.values(integrity)[0] === 'ok'
      const violations = db.prepare('PRAGMA foreign_key_check').all()
      const users = db.prepare('SELECT COUNT(*) AS n FROM users').get().n
      const companies = db.prepare('SELECT COUNT(*) AS n FROM companies').get().n
      const schemaVersion = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v
      if (!integrityOk) throw new Error('Restore drill: integrity_check falhou na cópia restaurada.')
      if (violations.length > 0) {
        throw new Error(`Restore drill: ${violations.length} violações de chave estrangeira na cópia restaurada.`)
      }
      return {
        ok: true,
        drill: 'PASS',
        backup: newest.name,
        backup_age_ms: backupAgeMs,
        schema_version: schemaVersion,
        users,
        companies,
        foreign_key_violations: 0,
        integrity: 'ok',
      }
    } finally {
      db.close()
    }
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

async function main() {
  loadLocalEnv()
  const config = readConfig()
  const report = await runRestoreDrill({
    backupDirectory: config.backupDirectory,
    key: readBackupKey(),
    databasePath: config.databasePath,
  })
  console.log(JSON.stringify(report, null, 2))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : 'Restore drill falhou')
    process.exitCode = 1
  })
}
