import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { openDatabase } from '../server/db.mjs'
import { hashPassword } from '../server/password.mjs'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGOs2NfDwMDAxMDAwMDAAAAVLgHGvYBZ9QAAAABJRU5ErkJggg=='

async function fixture(t) {
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const db = openDatabase(':memory:')
  const password = 'valid-password-for-test!'
  const hash = await hashPassword(password)
  const now = Date.now(), admin = randomUUID(), member = randomUUID()
  const add = db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)')
  add.run(admin, 'branding-admin@example.test', hash, now, now, 'superadmin')
  add.run(member, 'branding-member@example.test', hash, now, now, 'user')
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const base = 'http://127.0.0.1:' + server.address().port
  async function request(path, body, cookie, method = body === undefined ? 'GET' : 'POST', origin = config.origin) {
    const headers = {}
    if (cookie) headers.Cookie = cookie
    if (body !== undefined) { headers.Origin = origin; headers['Content-Type'] = 'application/json' }
    const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, payload: await response.json() }
  }
  async function signIn(email) {
    const response = await fetch(base + '/api/auth/login', { method: 'POST',
      headers: { Origin: config.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }) })
    assert.equal(response.status, 200)
    return response.headers.get('set-cookie')?.split(';')[0]
  }
  return { db, request, signIn }
}

test('perfil visual da empresa persiste banner, logo, descrição e site de forma isolada', async t => {
  const { db, request, signIn } = await fixture(t)
  const cookie = await signIn('branding-admin@example.test')
  const created = await request('/api/admin/companies', { name: 'Restaurante da Praça' }, cookie)
  assert.equal(created.status, 201)
  const id = created.payload.company.id
  const path = '/api/admin/companies/' + id
  const before = await request(path + '/details', undefined, cookie)
  assert.deepEqual(before.payload.details.branding, { logo: null, banner: null, description: '', website: '' })
  const update = await request(path, {
    name: 'Restaurante Novo', logo: png, banner: png,
    description: 'Cozinha artesanal da cidade.', website: 'https://restaurante.example/',
  }, cookie, 'PATCH')
  assert.equal(update.status, 200, JSON.stringify(update.payload))
  assert.equal(update.payload.company.name, 'Restaurante Novo')
  const details = await request(path + '/details', undefined, cookie)
  assert.equal(details.payload.details.branding.logo, png)
  assert.equal(details.payload.details.branding.banner, png)
  assert.equal(details.payload.details.branding.description, 'Cozinha artesanal da cidade.')
  assert.equal(details.payload.details.branding.website, 'https://restaurante.example/')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_branding WHERE company_id=?').get(id).n, 1)
  const list = await request('/api/admin/companies', undefined, cookie)
  assert.equal(JSON.stringify(list.payload).includes('base64,'), false)
  const removed = await request(path, { logo: null, banner: null, description: '', website: '' }, cookie, 'PATCH')
  assert.equal(removed.status, 200)
  assert.deepEqual((await request(path + '/details', undefined, cookie)).payload.details.branding,
    { logo: null, banner: null, description: '', website: '' })
})

test('upload inválido, origens externas e membros comuns não alteram o perfil', async t => {
  const { request, signIn } = await fixture(t)
  const admin = await signIn('branding-admin@example.test')
  const member = await signIn('branding-member@example.test')
  const id = (await request('/api/admin/companies', { name: 'Empresa Protegida' }, admin)).payload.company.id
  const path = '/api/admin/companies/' + id
  assert.equal((await request(path, { logo: png }, member, 'PATCH')).status, 403)
  assert.equal((await request(path + '/details', undefined, member)).status, 403)
  assert.equal((await request(path, { logo: png }, admin, 'PATCH', 'https://untrusted.example')).status, 403)
  for (const body of [
    { logo: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { logo: 'data:image/png;base64,AAAA' },
    { logo: 'data:image/png;base64,%%%%' },
    { logo: 'https://other.example/image.png' },
    { banner: { url: 'x' } },
    { description: '<script>alert(1)</script>' },
    { description: 'a'.repeat(281) },
    { website: 'javascript:alert(1)' },
    { website: 'http://insecure.example/' },
    { website: 'https://user:pass@example.org/' },
    { logo: png, role: 'owner' },
  ]) {
    const invalid = await request(path, body, admin, 'PATCH')
    assert.equal(invalid.status, 400, JSON.stringify(body).slice(0, 150))
  }
  const oversized = await request(path, { banner: 'data:image/png;base64,' + 'A'.repeat(1_500_000) }, admin, 'PATCH')
  assert.equal(oversized.status, 413)
  const details = await request(path + '/details', undefined, admin)
  assert.deepEqual(details.payload.details.branding, { logo: null, banner: null, description: '', website: '' })
})
