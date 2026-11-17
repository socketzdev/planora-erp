import { randomUUID } from 'node:crypto'
import { openDatabase } from '../../server/db.mjs'
import { createCompany } from '../../server/admin.mjs'

const [dbPath, actorId, mode, workerId, rawCount, key] = process.argv.slice(2)
if (!dbPath || !actorId || !['bulk', 'replay'].includes(mode)) {
  throw new Error('Invalid recovery test worker arguments')
}
const db = openDatabase(dbPath)
try {
  const actor = { id: actorId }
  if (mode === 'bulk') {
    const count = Number(rawCount)
    if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('Invalid count')
    for (let i = 0; i < count; i++) {
      const result = createCompany(db, actor, {
        name: 'Parallel Company ' + workerId + ' ' + i,
        idempotencyKey: randomUUID(),
      })
      if (!result.company || result.company.setupStatus !== 'ready' || result.replayed) {
        throw new Error('Failed to provision parallel company ' + workerId + '/' + i)
      }
    }
    process.stdout.write(JSON.stringify({ count }) + '\n')
  } else {
    const result = createCompany(db, actor, {
      name: 'Shared Idempotency Workload',
      idempotencyKey: key,
    })
    if (!result.company) throw new Error('Concurrent replay error: ' + result.error)
    process.stdout.write(JSON.stringify({
      id: result.company.id,
      replayed: result.replayed,
      setupStatus: result.company.setupStatus,
    }) + '\n')
  }
} finally {
  db.close()
}
