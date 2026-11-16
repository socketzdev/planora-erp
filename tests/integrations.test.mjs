import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'
import { csvCell, parseCompanyExportFilters } from '../server/integrations.mjs'

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const hash = await hashPassword('integration-test-password!')
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)')
  const stamp = Date.now()
  insert.run(randomUUID(), 'admin@example.test', hash, stamp, stamp, 'superadmin')
  insert.run(randomUUID(), 'member@example.test', hash, stamp, stamp, 'user')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const origin = 'http://127.0.0.1:' + server.address().port
  async function login(email) {
    const res = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: config.origin },
      body: JSON.stringify({ email, password: 'integration-test-password!' }),
    })
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  async function get(path, cookie) {
    return fetch(origin + path, { headers: cookie ? { Cookie: cookie } : {}, redirect: 'manual' })
  }
  return { db, login, get }
}

test('CSV encoding quotes delimiters and neutralizes spreadsheet formulas', () => {
  assert.equal(csvCell('A;B "Centro"'), '"A;B ""Centro"""')
  assert.equal(csvCell('=HYPERLINK(1)'), '"\t=HYPERLINK(1)"')
  assert.equal(csvCell('   @SUM(1)'), '"\t   @SUM(1)"')
  assert.equal(csvCell('－1'), '"\t－1"')
  assert.equal(csvCell('texto\r\nnovo'), '"texto novo"')
  assert.equal(csvCell('Seguro'), '"Seguro"')
  assert.equal(parseCompanyExportFilters(new URLSearchParams('status=wrong')).error, 'INVALID_FILTER')
  assert.equal(parseCompanyExportFilters(new URLSearchParams('search=' + 'x'.repeat(101))).error, 'INVALID_FILTER')
})

test('CSV export refuses unauthenticated and non-superadmin sessions', async t => {
  const { login, get } = await fixture(t)
  assert.equal((await get('/api/admin/companies/export.csv')).status, 401)
  const member = await login('member@example.test')
  const blocked = await get('/api/admin/companies/export.csv', member)
  assert.equal(blocked.status, 403)
  assert.equal(blocked.headers.get('content-type').startsWith('application/json'), true)
  const admin = await login('admin@example.test')
  assert.equal((await get('/api/admin/companies/export.csv?status=invalid', admin)).status, 400)
  assert.equal((await get('/api/admin/companies/export.csv?search=' + 'a'.repeat(101), admin)).status, 400)
})

test('CSV export streams filtered persisted data, protects formulas and audits access', async t => {
  const { db, login, get } = await fixture(t)
  const admin = await login('admin@example.test')
  const owner = db.prepare("SELECT id FROM users WHERE email = 'admin@example.test'").get().id
  const insert = db.prepare(
    "INSERT INTO companies(id,name,slug,phone,platform,status,created_at,created_by) VALUES(?,?,?,?, 'food',?,?,?)"
  )
  insert.run(randomUUID(), '=HYPERLINK("unsafe")', 'unsafe', '+55 (17) 99999-1111', 'active', Date.now(), owner)
  insert.run(randomUUID(), 'Papelaria Centro', 'papelaria', null, 'inactive', Date.now(), owner)
  const res = await get('/api/admin/companies/export.csv?status=active', admin)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/csv/)
  assert.match(res.headers.get('content-disposition'), /attachment; filename="planora-empresas.csv"/)
  const bytes = new Uint8Array(await res.arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  const csv = new TextDecoder().decode(bytes)
  assert.ok(csv.startsWith('"ID";"Empresa";"Telefone"'))
  assert.match(csv, /"\t=HYPERLINK\(""unsafe""\)"/)
  assert.match(csv, /"\t\+55 \(17\) 99999-1111"/)
  assert.doesNotMatch(csv, /Papelaria Centro/)
  const onlyPaper = await get('/api/admin/companies/export.csv?search=Papelaria', admin)
  assert.equal(onlyPaper.status, 200)
  assert.match(await onlyPaper.text(), /Papelaria Centro/)
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM auth_audit WHERE event='admin.companies_exported'").get().count, 2)
})

test('role revocation immediately blocks exported data', async t => {
  const { db, login, get } = await fixture(t)
  const admin = await login('admin@example.test')
  assert.equal((await get('/api/admin/companies/export.csv', admin)).status, 200)
  db.prepare("UPDATE users SET role='user' WHERE email='admin@example.test'").run()
  assert.equal((await get('/api/admin/companies/export.csv', admin)).status, 403)
})
