import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createApiServer } from '../server/app.mjs'
import { createCompany } from '../server/admin.mjs'
import { openDatabase } from '../server/db.mjs'
import { createSession } from '../server/store.mjs'
import { foodStreamCount } from '../server/food-realtime.mjs'

test('schema v26 is recorded and foreign keys are clean', t => {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=26').get().n, 1)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='food_orders'").get().sql, /'counter'/)
  assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='food_payments'").get().sql, /'counter'/)
})

test('v26 rebuild on a hand-built v23-shaped database preserves rows and cascades still work', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'planora-v26-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const path = join(folder, 'legacy.sqlite')
  const now = Date.now()
  const owner = randomUUID(), actor = randomUUID(), company = randomUUID()
  const workspace = company, table = randomUUID(), check = randomUUID()
  const order = randomUUID(), item = randomUUID(), job = randomUUID()
  const shift = randomUUID(), payment = randomUUID(), stock = randomUUID()
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA foreign_keys=ON')
  raw.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, password_changed_at INTEGER NOT NULL, mfa_last_step INTEGER NOT NULL DEFAULT -1);
    CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      phone TEXT, platform TEXT NOT NULL DEFAULT 'food', status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL, created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE admin_audit (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, event TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, description TEXT NOT NULL, applied_at INTEGER NOT NULL);
    CREATE TABLE food_workspaces (company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
      schema_version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
      provisioned_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE food_categories (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
      PRIMARY KEY (company_id, id));
    CREATE TABLE food_products (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, category_id TEXT NOT NULL, name TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK(price_cents>0),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at INTEGER NOT NULL,
      print_station TEXT NOT NULL DEFAULT 'kitchen' CHECK(print_station IN ('kitchen','bar')),
      PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,category_id) REFERENCES food_categories(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_tables (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, number INTEGER NOT NULL CHECK (number > 0), label TEXT NOT NULL,
      created_at INTEGER NOT NULL, PRIMARY KEY (company_id, id), UNIQUE (company_id, number));
    CREATE TABLE food_checks (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, table_id TEXT NOT NULL, guest_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('open','closed')),
      opened_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      opened_at INTEGER NOT NULL, closed_at INTEGER,
      PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,table_id) REFERENCES food_tables(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_orders (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, check_id TEXT,
      channel TEXT NOT NULL CHECK(channel IN ('table','delivery')),
      customer_name TEXT NOT NULL, delivery_address TEXT,
      status TEXT NOT NULL CHECK(status IN ('confirmed','preparing','ready','dispatched','delivered','cancelled')),
      assigned_courier TEXT REFERENCES users(id) ON DELETE SET NULL,
      total_cents INTEGER NOT NULL CHECK(total_cents>0),
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      delivery_zone TEXT, delivery_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(delivery_fee_cents>=0),
      delivery_eta_at INTEGER, delivery_failure TEXT, delivery_failed_at INTEGER, delivery_returned_at INTEGER,
      PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE);
    CREATE INDEX food_orders_by_status ON food_orders(company_id,status,created_at DESC);
    CREATE INDEX food_orders_by_courier ON food_orders(company_id,assigned_courier,status,created_at DESC);
    CREATE INDEX food_orders_by_check ON food_orders(company_id,check_id,created_at,id);
    CREATE TABLE food_order_items (company_id TEXT NOT NULL, order_id TEXT NOT NULL, position INTEGER NOT NULL,
      product_id TEXT NOT NULL, name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
      unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>0), print_station TEXT NOT NULL DEFAULT 'kitchen',
      note TEXT, PRIMARY KEY(company_id,order_id,position),
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_print_jobs (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, order_id TEXT NOT NULL,
      station TEXT NOT NULL DEFAULT 'all' CHECK(station IN ('all','kitchen','bar')),
      status TEXT NOT NULL CHECK(status IN ('queued','claimed','confirmed','failed','uncertain')),
      attempts INTEGER NOT NULL DEFAULT 0, claimed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      lease_until INTEGER, last_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      confirmed_at INTEGER, started_at INTEGER,
      PRIMARY KEY(company_id,id), UNIQUE(company_id,order_id,station),
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_cash_shifts (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, opened_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK(status IN ('open','closed')),
      opening_cash_cents INTEGER NOT NULL CHECK(opening_cash_cents BETWEEN 0 AND 1000000000),
      opened_at INTEGER NOT NULL, closed_by TEXT REFERENCES users(id) ON DELETE RESTRICT, closed_at INTEGER,
      expected_cash_cents INTEGER, counted_cash_cents INTEGER, difference_cents INTEGER,
      PRIMARY KEY(company_id,id));
    CREATE TABLE food_payments (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, shift_id TEXT NOT NULL,
      target_type TEXT NOT NULL CHECK(target_type IN ('check','delivery')),
      check_id TEXT, order_id TEXT,
      method TEXT NOT NULL CHECK(method IN ('cash','pix','card')),
      amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),
      verification TEXT NOT NULL DEFAULT 'manual_operator_attestation' CHECK(verification='manual_operator_attestation'),
      external_reference TEXT, recorded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      recorded_at INTEGER NOT NULL, voided_at INTEGER, voided_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
      void_reason TEXT, share_id TEXT, PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,shift_id) REFERENCES food_cash_shifts(company_id,id) ON DELETE CASCADE,
      FOREIGN KEY(company_id,check_id) REFERENCES food_checks(company_id,id) ON DELETE CASCADE,
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE,
      CHECK((target_type='check' AND check_id IS NOT NULL AND order_id IS NULL)
        OR (target_type='delivery' AND order_id IS NOT NULL AND check_id IS NULL)));
    CREATE TABLE food_stock_items (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL CHECK(unit IN ('g','ml','un')),
      quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0),
      minimum_quantity INTEGER NOT NULL DEFAULT 0 CHECK(minimum_quantity>=0),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(company_id,id));
    CREATE TABLE food_order_consumptions (company_id TEXT NOT NULL, order_id TEXT NOT NULL, stock_item_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity>0), PRIMARY KEY(company_id,order_id,stock_item_id),
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE,
      FOREIGN KEY(company_id,stock_item_id) REFERENCES food_stock_items(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_stock_movements (company_id TEXT NOT NULL, id TEXT NOT NULL,
      stock_item_id TEXT NOT NULL, delta INTEGER NOT NULL CHECK(delta!=0),
      reason TEXT NOT NULL CHECK(reason IN ('purchase','correction','waste','sale','cancel_return')),
      order_id TEXT, actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      note TEXT, created_at INTEGER NOT NULL, PRIMARY KEY(company_id,id),
      FOREIGN KEY(company_id,stock_item_id) REFERENCES food_stock_items(company_id,id) ON DELETE CASCADE,
      FOREIGN KEY(company_id,order_id) REFERENCES food_orders(company_id,id) ON DELETE CASCADE);
    CREATE TABLE food_events (company_id TEXT NOT NULL REFERENCES food_workspaces(company_id) ON DELETE CASCADE,
      id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      event TEXT NOT NULL, entity_id TEXT NOT NULL, details_json TEXT, created_at INTEGER NOT NULL,
      PRIMARY KEY(company_id,id));
  `)
  raw.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(owner, 'owner-v26@example.test', 'unused', now, now)
  raw.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at) VALUES(?,?,?,?,?)')
    .run(actor, 'actor-v26@example.test', 'unused', now, now)
  raw.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(company, 'Bistrô v23', 'bistro-v23', now, owner)
  raw.prepare('INSERT INTO food_workspaces(company_id,created_at,provisioned_by) VALUES(?,?,?)')
    .run(company, now, owner)
  raw.prepare('INSERT INTO food_tables(company_id,id,number,label,created_at) VALUES(?,?,?,?,?)')
    .run(company, table, 7, 'Mesa 7', now)
  raw.prepare("INSERT INTO food_checks(company_id,id,table_id,guest_name,status,opened_by,opened_at) VALUES(?,?,?,?,'open',?,?)")
    .run(company, check, table, 'Cliente v23', owner, now)
  raw.prepare("INSERT INTO food_orders(company_id,id,check_id,channel,customer_name,status,total_cents,created_by,created_at,updated_at) VALUES(?,?,?,'table',?,'confirmed',?,?,?,?)")
    .run(company, order, check, 'Cliente v23', 2500, owner, now, now)
  raw.prepare('INSERT INTO food_order_items(company_id,order_id,position,product_id,name,quantity,unit_price_cents) VALUES(?,?,?,?,?,?,?)')
    .run(company, order, 1, item, 'Prato v23', 1, 2500)
  raw.prepare("INSERT INTO food_print_jobs(company_id,id,order_id,station,status,created_at,updated_at) VALUES(?,?,?,'all','queued',?,?)")
    .run(company, job, order, now, now)
  raw.prepare("INSERT INTO food_cash_shifts(company_id,id,opened_by,status,opening_cash_cents,opened_at) VALUES(?,?,?,'open',?,?)")
    .run(company, shift, owner, 0, now)
  raw.prepare("INSERT INTO food_payments(company_id,id,shift_id,target_type,order_id,method,amount_cents,recorded_by,recorded_at) VALUES(?,?,?,'delivery',?,'cash',?,?,?)")
    .run(company, payment, shift, order, 2500, owner, now)
  raw.prepare("INSERT INTO food_stock_items(company_id,id,name,unit,quantity,minimum_quantity,created_at,updated_at) VALUES(?,?,?,'un',10,0,?,?)")
    .run(company, stock, 'Tomate', now, now)
  raw.prepare('INSERT INTO food_order_consumptions(company_id,order_id,stock_item_id,quantity) VALUES(?,?,?,?)')
    .run(company, order, stock, 2)
  raw.prepare("INSERT INTO food_stock_movements(company_id,id,stock_item_id,delta,reason,order_id,actor_id,created_at) VALUES(?,?,?,-2,'sale',?,?,?)")
    .run(company, randomUUID(), stock, order, owner, now)
  raw.prepare("INSERT INTO food_events(company_id,id,actor_id,event,entity_id,created_at) VALUES(?,?,?,'order.confirmed',?,?)")
    .run(company, randomUUID(), owner, order, now)
  const seed = raw.prepare('INSERT INTO schema_migrations(version,description,applied_at) VALUES(?,?,?)')
  for (let version = 1; version <= 23; version += 1) seed.run(version, 'legacy v' + version, now)
  raw.close()

  const db = openDatabase(path)
  t.after(() => db.close())
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version=26').get().n, 1)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_orders').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_order_items').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_print_jobs').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_payments').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_order_consumptions').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM food_stock_movements').get().n, 1)
  assert.equal(db.prepare('SELECT channel FROM food_orders WHERE id=?').get(order).channel, 'table')
  // The rebuilt CHECK now accepts the counter channel.
  db.prepare("INSERT INTO food_orders(company_id,id,channel,customer_name,status,total_cents,created_by,created_at,updated_at) VALUES(?,?,'counter','Balcão','confirmed',1000,?,?,?)")
    .run(company, randomUUID(), owner, now, now)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM food_orders WHERE channel='counter'").get().n, 1)
  // Cascades still work after the rebuild: deleting the company removes the
  // whole operational subtree.
  db.prepare('DELETE FROM companies WHERE id=?').run(company)
  for (const tableName of ['food_orders', 'food_order_items', 'food_print_jobs', 'food_payments',
    'food_order_consumptions', 'food_stock_movements', 'food_stock_items']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${tableName}`).get().n, 0, tableName + ' was not cascade-deleted')
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

function parseFrame(raw) {
  const frame = { id: null, event: null, data: null, comment: false }
  for (const line of raw.split('\n')) {
    if (line.startsWith('id: ')) frame.id = line.slice(4)
    else if (line.startsWith('event: ')) frame.event = line.slice(7)
    else if (line.startsWith('data: ')) frame.data = line.slice(6)
    else if (line.startsWith(':')) frame.comment = true
  }
  return frame
}

function openSse(url, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, res => {
      const client = { status: res.statusCode, frames: [], closed: false, destroy: () => { res.destroy(); req.destroy() } }
      let buffer = ''
      res.on('data', chunk => {
        buffer += chunk.toString('utf8')
        let index
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          client.frames.push(parseFrame(buffer.slice(0, index)))
          buffer = buffer.slice(index + 2)
        }
      })
      res.on('close', () => { client.closed = true })
      resolve(client)
    })
    req.on('error', reject)
  })
}

async function waitForFrame(client, predicate, timeoutMs = 5000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const found = client.frames.find(predicate)
    if (found) return found
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  throw new Error('Timed out waiting for SSE frame; received ' + JSON.stringify(client.frames))
}

async function buildServer(t) {
  const db = openDatabase(':memory:')
  const now = Date.now()
  const ids = { admin: randomUUID(), owner: randomUUID(), manager: randomUUID(), waiter: randomUUID(), cashier: randomUUID(), courier: randomUUID(), outsider: randomUUID() }
  const insert = db.prepare('INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,?,?,?)')
  for (const [name, id] of Object.entries(ids)) {
    insert.run(id, name + '@realtime.example', 'unused', name === 'admin' ? 'superadmin' : 'user', now, now)
  }
  const companyId = createCompany(db, { id: ids.admin }, { name: 'Restaurante Tempo Real' }).company.id
  const membership = db.prepare('INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,?,?,?)')
  membership.run(companyId, ids.owner, 'owner', 'owner', now)
  membership.run(companyId, ids.manager, 'member', 'manager', now)
  membership.run(companyId, ids.waiter, 'member', 'waiter', now)
  membership.run(companyId, ids.cashier, 'member', 'cashier', now)
  membership.run(companyId, ids.courier, 'member', 'courier', now)
  const plan = db.prepare("SELECT id FROM billing_plan_versions WHERE code='core' AND version=1").get().id
  db.prepare("INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,created_at,updated_at) VALUES(?,'core',?,'active','courtesy',?,?,?)")
    .run(companyId, plan, now + 86400000, now, now)
  const config = { mode: 'test', origin: 'http://localhost:5173', encryptionKey: randomBytes(32), trustedProxyIp: '' }
  const server = createApiServer({ config, db })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port
  const cookies = Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, 'planora_session=' + createSession(db, id)]))
  // closeAllConnections first: server.close() alone waits for open SSE
  // streams, which outlive the test body.
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); db.close() })
  async function request(path, actor = 'owner', method = 'GET', body, origin = config.origin) {
    const headers = {}
    if (actor) headers.Cookie = cookies[actor]
    if (method !== 'GET') headers.Origin = origin
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, data: await response.json().catch(() => null) }
  }
  return { db, url, companyId, request, cookies }
}

async function seedCatalog(ctx) {
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const category = await ctx.request(root + '/categories', 'owner', 'POST', { name: 'Cozinha', idempotencyKey: randomUUID() })
  assert.equal(category.status, 201)
  const product = await ctx.request(root + '/products', 'owner', 'POST', { categoryId: category.data.category.id, name: 'Prato', priceCents: 1000, idempotencyKey: randomUUID() })
  assert.equal(product.status, 201)
  const drink = await ctx.request(root + '/products', 'owner', 'POST', { categoryId: category.data.category.id, name: 'Suco', priceCents: 500, idempotencyKey: randomUUID() })
  assert.equal(drink.status, 201)
  return { product: product.data.product, drink: drink.data.product }
}

async function openTable(ctx, productId) {
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const table = await ctx.request(root + '/tables', 'owner', 'POST', { number: 12, idempotencyKey: randomUUID() })
  assert.equal(table.status, 201)
  const check = await ctx.request(root + '/checks', 'waiter', 'POST', { checkId: randomUUID(), tableId: table.data.table.id, guestName: 'João Maria', idempotencyKey: randomUUID() })
  assert.equal(check.status, 201)
  return check.data.check.id
}

test('SSE delivers live events, replays missed events on reconnect and rejects bad auth, roles and cursors', async t => {
  const ctx = await buildServer(t)
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const { product } = await seedCatalog(ctx)
  const checkId = await openTable(ctx, product.id)
  const clients = []
  t.after(() => { for (const client of clients) client.destroy() })

  const stream = await openSse(ctx.url + root + '/events', { Cookie: ctx.cookies.owner })
  clients.push(stream)
  assert.equal(stream.status, 200)
  const sync = await waitForFrame(stream, frame => frame.event === 'food.sync')
  const syncData = JSON.parse(sync.data)
  assert.ok(Number.isSafeInteger(syncData.cursor) && syncData.cursor > 0)
  const cursor = syncData.cursor

  const order = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'table', checkId, items: [{ productId: product.id, quantity: 2 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(order.status, 201)
  const live = await waitForFrame(stream, frame => frame.event === 'food.event' && JSON.parse(frame.data).event === 'order.confirmed')
  assert.equal(JSON.parse(live.data).entityId, order.data.order.id)
  assert.ok(Number(live.id) > cursor)

  stream.destroy()
  const missed = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'table', checkId, items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(missed.status, 201)
  const resumed = await openSse(ctx.url + root + '/events?lastEventId=' + live.id, { Cookie: ctx.cookies.owner })
  clients.push(resumed)
  assert.equal(resumed.status, 200)
  const replay = await waitForFrame(resumed, frame => frame.event === 'food.event' && JSON.parse(frame.data).entityId === missed.data.order.id)
  assert.equal(JSON.parse(replay.data).event, 'order.confirmed')
  assert.equal(resumed.frames.filter(frame => frame.event === 'food.event').length, 1)

  assert.equal((await ctx.request(root + '/events', null)).status, 401)
  assert.equal((await ctx.request(root + '/events', 'courier')).status, 403)
  assert.equal((await ctx.request(root + '/events', 'outsider')).status, 404)
  assert.equal((await ctx.request(root + '/events?lastEventId=abc', 'owner')).status, 400)
  assert.equal((await ctx.request(root + '/events?lastEventId=abc', 'owner')).data.code, 'INVALID_FOOD_CURSOR')
})

test('SSE enforces the per-tenant stream cap and frees the slot on disconnect', async t => {
  const ctx = await buildServer(t)
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const clients = []
  t.after(() => { for (const client of clients) client.destroy() })
  for (let index = 0; index < 20; index += 1) {
    const client = await openSse(ctx.url + root + '/events', { Cookie: ctx.cookies.owner })
    clients.push(client)
    assert.equal(client.status, 200)
    await waitForFrame(client, frame => frame.event === 'food.sync')
  }
  assert.equal(foodStreamCount(ctx.companyId), 20)
  const rejected = await ctx.request(root + '/events', 'owner')
  assert.equal(rejected.status, 429)
  assert.equal(rejected.data.code, 'TOO_MANY_STREAMS')
  clients[0].destroy()
  const start = Date.now()
  while (foodStreamCount(ctx.companyId) !== 19 && Date.now() - start < 5000) {
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.equal(foodStreamCount(ctx.companyId), 19)
  const replacement = await openSse(ctx.url + root + '/events', { Cookie: ctx.cookies.owner })
  clients.push(replacement)
  assert.equal(replacement.status, 200)
  await waitForFrame(replacement, frame => frame.event === 'food.sync')
})

test('KDS lists open tickets oldest-first, filters by station and follows the same progression', async t => {
  const ctx = await buildServer(t)
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const { product, drink } = await seedCatalog(ctx)
  const station = await ctx.request(root + '/products/' + drink.id + '/print-station', 'owner', 'PATCH', { station: 'bar', idempotencyKey: randomUUID() })
  assert.equal(station.status, 200)
  const checkId = await openTable(ctx, product.id)
  const first = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'table', checkId, items: [{ productId: product.id, quantity: 1 }, { productId: drink.id, quantity: 2 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(first.status, 201)
  const second = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'table', checkId, items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(second.status, 201)

  const kds = await ctx.request(root + '/kds', 'owner')
  assert.equal(kds.status, 200)
  assert.equal(kds.data.kds.tickets.length, 2)
  assert.equal(kds.data.kds.tickets[0].id, first.data.order.id)
  assert.equal(kds.data.kds.tickets[0].status, 'confirmed')
  assert.equal(kds.data.kds.tickets[0].items.length, 2)
  assert.equal(kds.data.kds.tickets[0].printPending, true)
  assert.ok(kds.data.kds.tickets[0].elapsedSeconds >= 0)
  assert.ok(kds.data.kds.tickets[0].statusSeconds >= 0)
  assert.equal(kds.data.kds.tickets[0].tableNumber, 12)

  const bar = await ctx.request(root + '/kds?station=bar', 'owner')
  assert.equal(bar.data.kds.tickets.length, 1)
  assert.equal(bar.data.kds.tickets[0].items.length, 1)
  assert.equal(bar.data.kds.tickets[0].items[0].station, 'bar')
  const kitchen = await ctx.request(root + '/kds?station=kitchen', 'owner')
  assert.equal(kitchen.data.kds.tickets.length, 2)
  assert.ok(kitchen.data.kds.tickets.every(ticket => ticket.items.every(item => item.station === 'kitchen')))

  const preparing = await ctx.request(root + '/orders/' + first.data.order.id + '/status', 'owner', 'PATCH', { status: 'preparing', idempotencyKey: randomUUID() })
  assert.equal(preparing.status, 200)
  const ready = await ctx.request(root + '/orders/' + first.data.order.id + '/status', 'owner', 'PATCH', { status: 'ready', idempotencyKey: randomUUID() })
  assert.equal(ready.status, 200)
  const afterReady = await ctx.request(root + '/kds', 'owner')
  assert.equal(afterReady.data.kds.tickets.length, 2)
  assert.equal(afterReady.data.kds.tickets.find(ticket => ticket.id === first.data.order.id).status, 'ready')

  const cancelled = await ctx.request(root + '/orders/' + second.data.order.id + '/status', 'owner', 'PATCH', { status: 'cancelled', idempotencyKey: randomUUID() })
  assert.equal(cancelled.status, 200)
  const afterCancel = await ctx.request(root + '/kds', 'owner')
  assert.equal(afterCancel.data.kds.tickets.length, 1)
  assert.equal(afterCancel.data.kds.tickets[0].id, first.data.order.id)

  assert.equal((await ctx.request(root + '/kds', 'courier')).status, 403)
  assert.equal((await ctx.request(root + '/kds?station=oven', 'owner')).status, 400)
})

test('counter POS creates, pays and cancels with the counter rules', async t => {
  const ctx = await buildServer(t)
  const root = '/api/tenants/' + ctx.companyId + '/food'
  const { product } = await seedCatalog(ctx)

  const unnamed = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'counter', items: [{ productId: product.id, quantity: 2 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(unnamed.status, 201)
  assert.equal(unnamed.data.order.channel, 'counter')
  assert.equal(unnamed.data.order.customerName, 'Balcão')
  assert.equal(unnamed.data.order.checkId, null)
  assert.equal(unnamed.data.order.totalCents, 2000)

  const named = await ctx.request(root + '/orders', 'cashier', 'POST', {
    channel: 'counter', customerName: 'Ana', items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(named.status, 201)
  assert.equal(named.data.order.customerName, 'Ana')

  assert.equal((await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'counter', checkId: randomUUID(), items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })).status, 400)
  assert.equal((await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'counter', deliveryAddress: 'Rua X, 1', items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })).status, 400)
  assert.equal((await ctx.request(root + '/orders', 'courier', 'POST', {
    channel: 'counter', items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })).status, 403)

  const snapshot = await ctx.request(root + '/snapshot', 'owner')
  assert.ok(snapshot.data.snapshot.orders.some(order => order.channel === 'counter' && order.customerName === 'Balcão'))

  const shift = await ctx.request(root + '/register/shifts', 'owner', 'POST', { openingCashCents: 0, idempotencyKey: randomUUID() })
  assert.equal(shift.status, 201)
  const payment = await ctx.request(root + '/register/payments', 'cashier', 'POST', {
    targetType: 'counter', targetId: unnamed.data.order.id, method: 'cash', amountCents: 2000, confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(payment.status, 201)
  assert.equal(payment.data.balance.remainingCents, 0)

  const register = await ctx.request(root + '/register', 'cashier')
  assert.equal(register.status, 200)
  const counterAccount = register.data.register.counterOrders.find(item => item.targetId === unnamed.data.order.id)
  assert.equal(counterAccount.targetType, 'counter')
  assert.equal(counterAccount.remainingCents, 0)
  assert.ok(register.data.register.counterOrders.some(item => item.targetId === named.data.order.id && item.remainingCents === 1000))

  const blockedCancel = await ctx.request(root + '/orders/' + unnamed.data.order.id + '/status', 'owner', 'PATCH', { status: 'cancelled', idempotencyKey: randomUUID() })
  assert.equal(blockedCancel.status, 409)
  assert.equal(blockedCancel.data.code, 'ORDER_HAS_PAYMENTS')

  const preparing = await ctx.request(root + '/orders/' + named.data.order.id + '/status', 'owner', 'PATCH', { status: 'preparing', idempotencyKey: randomUUID() })
  assert.equal(preparing.status, 200)
  const ready = await ctx.request(root + '/orders/' + named.data.order.id + '/status', 'owner', 'PATCH', { status: 'ready', idempotencyKey: randomUUID() })
  assert.equal(ready.status, 200)
  const dispatched = await ctx.request(root + '/orders/' + named.data.order.id + '/status', 'owner', 'PATCH', { status: 'dispatched', idempotencyKey: randomUUID() })
  assert.equal(dispatched.status, 409)
  assert.equal(dispatched.data.code, 'INVALID_ORDER_TRANSITION')

  const third = await ctx.request(root + '/orders', 'waiter', 'POST', {
    channel: 'counter', items: [{ productId: product.id, quantity: 1 }], confirmed: true, idempotencyKey: randomUUID(),
  })
  assert.equal(third.status, 201)
  const cancelled = await ctx.request(root + '/orders/' + third.data.order.id + '/status', 'owner', 'PATCH', { status: 'cancelled', idempotencyKey: randomUUID() })
  assert.equal(cancelled.status, 200)
})
