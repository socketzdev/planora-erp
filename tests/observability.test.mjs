import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkReadiness, createLogger, createMetrics, normalizeRoute, redact } from '../server/observability.mjs'
import { openDatabase } from '../server/db.mjs'
import { createApiServer } from '../server/app.mjs'

test('normalizeRoute collapses UUIDs and numeric ids, keeps static segments', () => {
  assert.equal(
    normalizeRoute('/api/tenants/123e4567-e89b-12d3-a456-426614174000/food/orders'),
    '/api/tenants/:id/food/orders')
  assert.equal(normalizeRoute('/api/admin/companies/42/food-panel'), '/api/admin/companies/:id/food-panel')
  assert.equal(normalizeRoute('/api/tenants/abcdef0123456789abcdef0123456789/orders'), '/api/tenants/:id/orders')
  assert.equal(normalizeRoute('/api/health'), '/api/health')
  assert.equal(normalizeRoute('/api/auth/login'), '/api/auth/login')
})

test('redact hides secrets by field name, nested, and keeps ordinary fields', () => {
  const out = redact({
    password: 'hunter2',
    user: { email: 'a@example.com', token: 'tok', mfa_secret: 's' },
    items: [{ api_key: 'k', name: 'soup' }],
    Authorization: 'Bearer abc',
    backup_status: 'ok',
    count: 3,
  })
  assert.equal(out.password, '[redacted]')
  assert.equal(out.user.token, '[redacted]')
  assert.equal(out.user.mfa_secret, '[redacted]')
  assert.equal(out.items[0].api_key, '[redacted]')
  assert.equal(out.Authorization, '[redacted]')
  assert.equal(out.user.email, 'a@example.com')
  assert.equal(out.items[0].name, 'soup')
  assert.equal(out.backup_status, 'ok')
  assert.equal(out.count, 3)
})

test('request logger writes one JSON line with method/route/status/latency and no IP, body, cookie or token', () => {
  const lines = []
  const logger = createLogger(line => lines.push(line))
  logger.request({ method: 'GET', route: '/api/health', status: 200, latencyMs: 1.234 })
  logger.error('something_failed', { password: 'hunter2', detail: 'disk full' })
  assert.equal(lines.length, 2)
  const request = JSON.parse(lines[0])
  assert.equal(request.event, 'http_request')
  assert.equal(request.method, 'GET')
  assert.equal(request.route, '/api/health')
  assert.equal(request.status, 200)
  assert.equal(request.latency_ms, 1.234)
  assert.equal(typeof request.ts, 'string')
  for (const line of lines) {
    assert.doesNotMatch(line, /"ip"/i)
    assert.doesNotMatch(line, /cookie/i)
    assert.doesNotMatch(line, /hunter2/)
    assert.doesNotMatch(line, /"body"/i)
  }
  assert.equal(JSON.parse(lines[1]).password, '[redacted]')
  assert.equal(JSON.parse(lines[1]).detail, 'disk full')
})

test('metrics aggregate counts, 4xx/5xx errors and mean/p50/p95/max from buckets', () => {
  const metrics = createMetrics()
  for (let i = 0; i < 10; i++) metrics.record('/api/health', 200, 10)
  for (let i = 0; i < 10; i++) metrics.record('/api/health', 200, 100)
  metrics.record('/api/health', 404, 50)
  metrics.record('/api/health', 500, 50)
  metrics.record('/api/health', 500, 50)
  const route = metrics.snapshot().routes['/api/health']
  assert.equal(route.count, 23)
  assert.equal(route.errors_4xx, 1)
  assert.equal(route.errors_5xx, 2)
  assert.equal(route.mean_ms, 54.348)
  assert.equal(route.p50_ms, 50)
  assert.equal(route.p95_ms, 100)
  assert.equal(route.max_ms, 100)
})

test('metrics cap route cardinality and aggregate the overflow', () => {
  const metrics = createMetrics({ maxRoutes: 3 })
  for (const route of ['/a', '/b', '/c', '/d', '/e']) metrics.record(route, 200, 5)
  const snapshot = metrics.snapshot()
  assert.equal(snapshot.total_requests, 5)
  assert.equal(snapshot.routes_tracked, 4)
  assert.equal(snapshot.routes['/a'].count, 1)
  assert.equal(snapshot.routes['__other__'].count, 2)
})

async function startServer(t, extraConfig = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'planora-observability-test-'))
  t.after(async () => { await rm(directory, { recursive: true, force: true }) })
  const dbPath = join(directory, 'live.sqlite')
  const db = openDatabase(dbPath)
  const lines = []
  const config = {
    mode: 'test', origin: 'http://localhost:5173',
    encryptionKey: randomBytes(32), trustedProxyIp: '',
    databasePath: dbPath, backupDirectory: join(directory, 'backups'),
    readinessMinFreeBytes: 1,
    ...extraConfig,
  }
  const server = createApiServer({ config, db,
    observability: { logger: createLogger(line => lines.push(line)) } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    db.close()
  })
  return { base: 'http://127.0.0.1:' + server.address().port, lines }
}

test('GET /api/metrics aggregates requests and GET /api/health/ready reports real checks', async t => {
  const { base, lines } = await startServer(t)
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { ok: true })
  await fetch(base + '/api/health')
  assert.equal((await fetch(base + '/api/definitely-missing')).status, 404)
  const readyResponse = await fetch(base + '/api/health/ready')
  assert.equal(readyResponse.status, 200)
  const ready = await readyResponse.json()
  assert.equal(ready.ready, true)
  assert.equal(ready.checks.database.ok, true)
  assert.equal(ready.checks.database.integrity, 'ok')
  assert.equal(ready.checks.database.foreign_key_violations, 0)
  assert.equal(ready.checks.disk.ok, true)
  assert.equal(ready.checks.wal.ok, true)
  // No backup exists yet: advisory only, readiness stays 200.
  assert.equal(ready.checks.backup.status, 'missing')
  const metrics = await (await fetch(base + '/api/metrics')).json()
  assert.ok(metrics.routes['/api/health'].count >= 2)
  assert.equal(metrics.routes['/api/definitely-missing'].errors_4xx, 1)
  assert.ok(metrics.total_requests >= 4)
  const requests = lines.map(line => JSON.parse(line)).filter(entry => entry.event === 'http_request')
  assert.ok(requests.some(entry => entry.method === 'GET' && entry.route === '/api/health' && entry.status === 200))
  assert.ok(requests.every(entry => typeof entry.latency_ms === 'number'))
  assert.equal(JSON.stringify(lines).includes('127.0.0.1'), false)
})

test('GET /api/health/ready returns 503 when the disk floor cannot be met', async t => {
  const { base } = await startServer(t, { readinessMinFreeBytes: Number.MAX_SAFE_INTEGER })
  const response = await fetch(base + '/api/health/ready')
  assert.equal(response.status, 503)
  const body = await response.json()
  assert.equal(body.ready, false)
  assert.equal(body.checks.disk.ok, false)
  assert.equal(body.checks.database.ok, true)
  // Readiness also fails closed when the database check itself throws.
  const closed = { prepare: () => { throw new Error('boom') } }
  const failed = checkReadiness(closed, { databasePath: ':memory:', backupDirectory: '/nonexistent-dir', readinessMinFreeBytes: 0 })
  assert.equal(failed.ready, false)
  assert.equal(failed.checks.database.ok, false)
  assert.equal(failed.checks.backup.status, 'missing')
})
