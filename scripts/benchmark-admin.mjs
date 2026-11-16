import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import { openDatabase, inTransaction } from '../server/db.mjs'
import { adminOverview, listCompanies } from '../server/admin.mjs'

const sizes = [1000, 10000, 100000]
const db = openDatabase(':memory:')
const owner = randomUUID()
const time = Date.now()
db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)')
  .run(owner, 'benchmark@example.test', 'benchmark-only', time, time, 'superadmin')
const insert = db.prepare(
  'INSERT INTO companies(id,name,slug,platform,status,created_at,created_by) VALUES(?,?,?, ?, ?, ?, ?)'
)
const results = []
let count = 0
for (const size of sizes) {
  const start = performance.now()
  inTransaction(db, () => {
    for (let i = count; i < size; i++) {
      insert.run(randomUUID(), 'Empresa número ' + i, 'empresa-' + i,
        'food', i % 5 === 0 ? 'inactive' : 'active', time - i * 180000, owner)
    }
  })
  count = size
  const seededMs = performance.now() - start
  const begin = performance.now()
  const overview = adminOverview(db)
  const overviewMs = performance.now() - begin
  const listBegin = performance.now()
  const page = listCompanies(db, new URLSearchParams('page=1&limit=20'))
  const listMs = performance.now() - listBegin
  results.push({
    companies: size,
    seedMs: Number(seededMs.toFixed(2)),
    overviewMs: Number(overviewMs.toFixed(2)),
    listMs: Number(listMs.toFixed(2)),
    pageRows: page.companies.length,
    total: overview.summary.totalCompanies,
    heapMB: Number((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)),
  })
}
console.table(results)
db.close()
