// Child process for tests/persistence-hardening.test.mjs.
// Creates actual SQLite WAL writes from independent processes, not Promise-only concurrency.
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { createCompany } from '../server/admin.mjs'

const [, , filePath, actorId, rawCount] = process.argv
const count = Number(rawCount)
if (!filePath || !actorId || !Number.isSafeInteger(count) || count < 1 || count > 500) {
  process.stderr.write('Invalid persistence worker arguments\n')
  process.exitCode = 2
} else {
  const db = openDatabase(filePath)
  try {
    for (let i = 0; i < count; i++) {
      const key = randomUUID()
      const created = createCompany(db, { id: actorId }, {
        name: 'Writer ' + process.pid + ' Company ' + i,
        idempotencyKey: key,
      })
      if (!created.company || created.company.setupStatus !== 'ready' || created.replayed) {
        throw new Error('Provision failed at ' + i + ': ' + JSON.stringify(created))
      }
    }
    process.stdout.write(JSON.stringify({ created: count, pid: process.pid }) + '\n')
  } finally { db.close() }
}
