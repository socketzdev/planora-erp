import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { openDatabase } from '../server/db.mjs'
import { audit, createSession } from '../server/store.mjs'
import { hashPassword } from '../server/password.mjs'
import { createTotpSecret, encryptSecret, generateTotpCode, recoveryCodeHash } from '../server/mfa.mjs'

const PASSWORD = 'senha-correta-12345'

async function setup(t) {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); db.close() })
  const url = 'http://127.0.0.1:' + server.address().port
  const passwordHash = await hashPassword(PASSWORD)
  async function createUser(email, role = 'user', platformRole = 'owner', mfa = false) {
    const id = randomUUID()
    let secret = null
    db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at,mfa_secret_cipher) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, email, passwordHash, role, platformRole, now, now,
        mfa ? encryptSecret(secret = createTotpSecret(), config.encryptionKey) : null)
    return { id, email, secret }
  }
  function request(path, actor, method = 'GET', body, origin = config.origin) {
    const headers = {}
    if (actor) headers.Cookie = 'planora_session=' + createSession(db, actor.id)
    if (method !== 'GET') headers.Origin = origin
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    return fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      .then(async response => ({ status: response.status, data: await response.json().catch(() => null) }))
  }
  return { db, config, now, createUser, request }
}

test('LGPD export returns own data only, never secrets', async t => {
  const { db, createUser, request } = await setup(t)
  const user = await createUser('titular@exemplo.com')
  const admin = await createUser('admin-export@exemplo.com', 'superadmin', 'owner')
  audit(db, 'auth.login_success', user.id)
  const companyId = createCompany(db, { id: admin.id }, { name: 'Restaurante Export' }).company.id
  db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
    .run(companyId, user.id, 'owner', 'owner', Date.now())
  db.prepare('INSERT INTO company_invitations(token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at) VALUES(?,?,?,?,?,?,?)')
    .run(randomUUID(), companyId, user.email, 'waiter', user.id, Date.now(), Date.now() + 3600000)
  const response = await request('/api/auth/privacy/export', user)
  assert.equal(response.status, 200)
  assert.equal(response.data.account.email, 'titular@exemplo.com')
  assert.equal(response.data.account.mfaEnabled, false)
  assert.equal(response.data.sessions.length, 1)
  assert.equal(response.data.memberships.length, 1)
  assert.equal(response.data.invitationsReceived.length, 1)
  assert.equal(response.data.authEvents[0].event, 'auth.login_success')
  const serialized = JSON.stringify(response.data)
  for (const secret of ['password_hash', 'mfa_secret', 'mfa_pending', 'token_hash', 'recovery',
    'code_hash', 'secret_cipher', PASSWORD]) assert.ok(!serialized.includes(secret), `export vazou: ${secret}`)
  assert.equal((await request('/api/auth/privacy/export', null)).status, 401)
})

test('LGPD delete-account anonymizes with password, exact email and MFA factor', async t => {
  const { db, config, createUser, request } = await setup(t)
  const user = await createUser('adeus@exemplo.com', 'user', 'owner', true)
  const admin = await createUser('admin-adeus@exemplo.com', 'superadmin', 'owner')
  const code = generateTotpCode(user.secret, Math.floor(Date.now() / 30000))
  db.prepare('INSERT INTO recovery_codes(user_id,code_hash) VALUES(?,?)')
    .run(user.id, recoveryCodeHash('AABBCC-112233-445566-778899', config.encryptionKey))
  db.prepare('INSERT INTO whatsapp_challenges(id,user_id,purpose,phone,code_hash,expires_at) VALUES(?,?,?,?,?,?)')
    .run(randomUUID(), user.id, 'login', '+5511999999999', 'hash', Date.now() + 60000)
  db.prepare("UPDATE users SET whatsapp_phone='+5511999999999' WHERE id=?").run(user.id)
  db.prepare('INSERT INTO platform_notifications(id,recipient_id,event_key,category,title,body,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(randomUUID(), user.id, 'test:1', 'security', 't', 'b', Date.now())
  const companyId = createCompany(db, { id: admin.id }, { name: 'Restaurante Adeus' }).company.id
  db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
    .run(companyId, user.id, 'member', 'waiter', Date.now())
  const wrongEmail = await request('/api/auth/privacy/delete-account', user, 'POST',
    { password: PASSWORD, confirmEmail: 'outro@exemplo.com', code })
  assert.equal(wrongEmail.status, 400)
  assert.equal(wrongEmail.data.code, 'EMAIL_MISMATCH')
  const wrongPassword = await request('/api/auth/privacy/delete-account', user, 'POST',
    { password: 'senha-errada-12345', confirmEmail: user.email, code })
  assert.equal(wrongPassword.status, 401)
  const deleted = await request('/api/auth/privacy/delete-account', user, 'POST',
    { password: PASSWORD, confirmEmail: user.email, code })
  assert.equal(deleted.status, 200)
  assert.equal(deleted.data.deleted, true)
  const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id)
  assert.equal(row.active, 0)
  assert.match(row.email, /^excluido-[0-9a-f]+@anonimo\.planora\.local$/)
  assert.equal(row.password_hash, 'deleted')
  assert.equal(row.mfa_secret_cipher, null)
  assert.equal(row.whatsapp_phone, null)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(user.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id=?').get(user.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM whatsapp_challenges WHERE user_id=?').get(user.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM platform_notifications WHERE recipient_id=?').get(user.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM company_memberships WHERE user_id=?').get(user.id).n, 0)
  assert.equal(db.prepare("SELECT event FROM auth_audit WHERE user_id=? AND event='auth.account_deleted'").get(user.id).event,
    'auth.account_deleted')
  assert.equal((await request('/api/auth/privacy/export', user)).status, 401)
})

test('LGPD delete-account refuses the sole platform owner', async t => {
  const { db, createUser, request } = await setup(t)
  const owner = await createUser('dono@exemplo.com', 'superadmin', 'owner')
  const refused = await request('/api/auth/privacy/delete-account', owner, 'POST',
    { password: PASSWORD, confirmEmail: owner.email })
  assert.equal(refused.status, 409)
  assert.equal(refused.data.code, 'SOLE_PLATFORM_OWNER')
  assert.equal(db.prepare('SELECT active FROM users WHERE id=?').get(owner.id).active, 1)
  await createUser('dono2@exemplo.com', 'superadmin', 'owner')
  const allowed = await request('/api/auth/privacy/delete-account', owner, 'POST',
    { password: PASSWORD, confirmEmail: owner.email })
  assert.equal(allowed.status, 200)
})

test('LGPD delete-account refuses the last owner of an active company', async t => {
  const { db, createUser, request } = await setup(t)
  const admin = await createUser('admin@exemplo.com', 'superadmin', 'owner')
  const owner = await createUser('unico@exemplo.com')
  const companyId = createCompany(db, { id: admin.id }, { name: 'Restaurante Unico' }).company.id
  db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
    .run(companyId, owner.id, 'owner', 'owner', Date.now())
  const refused = await request('/api/auth/privacy/delete-account', owner, 'POST',
    { password: PASSWORD, confirmEmail: owner.email })
  assert.equal(refused.status, 409)
  assert.equal(refused.data.code, 'LAST_COMPANY_OWNER')
  const second = await createUser('segundo@exemplo.com')
  db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
    .run(companyId, second.id, 'owner', 'owner', Date.now())
  const allowed = await request('/api/auth/privacy/delete-account', owner, 'POST',
    { password: PASSWORD, confirmEmail: owner.email })
  assert.equal(allowed.status, 200)
})

test('LGPD anonymize-customer preserves order values and audits counts only', async t => {
  const { db, now, createUser, request } = await setup(t)
  const admin = await createUser('admin@exemplo.com', 'superadmin', 'owner')
  const owner = await createUser('dono@exemplo.com')
  const waiter = await createUser('garcom@exemplo.com')
  const companyId = createCompany(db, { id: admin.id }, { name: 'Restaurante LGPD' }).company.id
  const membership = db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  membership.run(companyId, owner.id, 'owner', 'owner', now)
  membership.run(companyId, waiter.id, 'member', 'waiter', now)
  const plan = db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get().id
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId, plan, now + 86400000, now, now)
  const root = '/api/tenants/' + companyId + '/food'
  const category = await request(root + '/categories', owner, 'POST', { name: 'Cozinha', idempotencyKey: randomUUID() })
  assert.equal(category.status, 201)
  const product = await request(root + '/products', owner, 'POST',
    { categoryId: category.data.category.id, name: 'Prato', priceCents: 2500, idempotencyKey: randomUUID() })
  assert.equal(product.status, 201)
  const table = await request(root + '/tables', owner, 'POST', { number: 5, idempotencyKey: randomUUID() })
  assert.equal(table.status, 201)
  const check = await request(root + '/checks', waiter, 'POST',
    { checkId: randomUUID(), tableId: table.data.table.id, guestName: 'Maria Silva', idempotencyKey: randomUUID() })
  assert.equal(check.status, 201)
  const order = await request(root + '/orders', waiter, 'POST',
    { channel: 'table', checkId: check.data.check.id, items: [{ productId: product.data.product.id, quantity: 2 }], confirmed: true, idempotencyKey: randomUUID() })
  assert.equal(order.status, 201)
  assert.equal(order.data.order.totalCents, 5000)
  const shift = await request(root + '/register/shifts', owner, 'POST', { openingCashCents: 10000, idempotencyKey: randomUUID() })
  assert.equal(shift.status, 201)
  const payment = await request(root + '/register/payments', owner, 'POST',
    { targetType: 'check', targetId: check.data.check.id, method: 'pix', amountCents: 5000, confirmed: true, idempotencyKey: randomUUID() })
  assert.equal(payment.status, 201)
  const delivery = await request(root + '/orders', owner, 'POST',
    { channel: 'delivery', customerName: 'Maria Silva', deliveryAddress: 'Rua das Flores, 123', items: [{ productId: product.data.product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID() })
  assert.equal(delivery.status, 201)
  assert.equal((await request(root + '/privacy/anonymize-customer', waiter, 'POST', { customerName: 'Maria Silva' })).status, 403)
  assert.equal((await request(root + '/privacy/anonymize-customer', owner, 'POST', { customerName: 'Ninguem Aqui' })).status, 404)
  const anonymized = await request(root + '/privacy/anonymize-customer', owner, 'POST', { customerName: 'Maria Silva' })
  assert.equal(anonymized.status, 200)
  assert.deepEqual(anonymized.data.anonymized, { orders: 2, checks: 1 })
  const orders = db.prepare('SELECT customer_name, delivery_address, total_cents, status FROM food_orders WHERE company_id=?').all(companyId)
  assert.equal(orders.length, 2)
  for (const row of orders) {
    assert.equal(row.customer_name, 'Cliente removido (LGPD)')
    assert.equal(row.delivery_address, null)
  }
  assert.deepEqual(orders.map(row => row.total_cents).sort((a, b) => a - b), [2500, 5000])
  assert.equal(db.prepare("SELECT guest_name FROM food_checks WHERE company_id=?").get(companyId).guest_name, 'Cliente removido (LGPD)')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_payments WHERE company_id=?').get(companyId).n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_cash_shifts WHERE company_id=?').get(companyId).n, 1)
  const event = db.prepare("SELECT details_json FROM food_events WHERE company_id=? AND event='food.customer_anonymized'").get(companyId)
  assert.ok(event)
  assert.equal(JSON.parse(event.details_json).orders, 2)
  assert.ok(!event.details_json.includes('Maria Silva'))
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM food_events WHERE company_id=? AND details_json LIKE '%Maria Silva%'").get(companyId).n, 0)
})

test('LGPD privacy mutations enforce exact Origin', async t => {
  const { createUser, request } = await setup(t)
  const user = await createUser('origem@exemplo.com')
  const wrong = 'https://errada.exemplo.com'
  assert.equal((await request('/api/auth/privacy/delete-account', user, 'POST',
    { password: PASSWORD, confirmEmail: user.email }, wrong)).status, 403)
  assert.equal((await request('/api/tenants/00000000-0000-4000-8000-000000000000/food/privacy/anonymize-customer', user, 'POST',
    { customerName: 'Alguem' }, wrong)).status, 403)
})
