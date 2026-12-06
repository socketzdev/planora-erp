import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openDatabase } from '../server/db.mjs'
import { createCompany, updateCompanyStatus, adminOverview } from '../server/admin.mjs'
import { readConfig } from '../server/config.mjs'
import { requestIp } from '../server/store.mjs'

function setup(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const actor = { id: randomUUID() }
  const timestamp = Date.now()
  db.prepare('INSERT INTO users(id,email,password_hash,created_at,password_changed_at,role) VALUES(?,?,?,?,?,?)')
    .run(actor.id, 'auditor@example.test', 'test-only-hash', timestamp, timestamp, 'superadmin')
  return { db, actor }
}

test('replaying the same registration returns the original company without duplicating audit', t => {
  const { db, actor } = setup(t)
  const key = randomUUID()
  const first = createCompany(db, actor, { name: 'Bela Padaria', phone: '(17) 99999-1111', idempotencyKey: key })
  assert.equal(first.replayed, false)
  assert.equal(first.company.setupStatus, 'ready')
  const second = createCompany(db, actor, { name: 'Bela Padaria', phone: '(17) 99999-1111', idempotencyKey: key })
  assert.equal(second.replayed, true)
  assert.equal(second.company.id, first.company.id)
  assert.deepEqual(createCompany(db, actor, { name: 'Outro Negócio', idempotencyKey: key }), { error: 'IDEMPOTENCY_CONFLICT' })
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM companies').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n, 2)
  const settings = db.prepare('SELECT locale, currency, timezone FROM company_settings WHERE company_id = ?').get(first.company.id)
  assert.equal(settings.locale, 'pt-BR')
  assert.equal(settings.currency, 'BRL')
  assert.equal(settings.timezone, 'America/Sao_Paulo')
  const dashboard = adminOverview(db)
  assert.equal(dashboard.summary.notConfiguredCompanies, 0)
  assert.equal(dashboard.activity[0].event, 'admin.company_workspace_provisioned')
})

test('status transition audit captures both old and new states', t => {
  const { db, actor } = setup(t)
  const created = createCompany(db, actor, { name: 'Mercado do Centro', idempotencyKey: randomUUID() })
  const updated = updateCompanyStatus(db, actor, created.company.id, { status: 'inactive' })
  assert.equal(updated.company.setupStatus, 'ready')
  const activity = adminOverview(db).activity
  assert.equal(activity[0].event, 'admin.company_status_changed')
  assert.deepEqual(activity[0].details, { previousStatus: 'active', status: 'inactive' })
  assert.equal(activity[1].event, 'admin.company_workspace_provisioned')
  assert.equal(activity[2].event, 'admin.company_created')
  assert.equal(activity.length, 3)
})

test('legacy database gains additive columns, settings, and migration versions through twenty-four', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'planora-migration-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const path = join(folder, 'legacy.sqlite')
  const raw = new DatabaseSync(path)
  raw.exec("CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, phone TEXT, platform TEXT NOT NULL DEFAULT 'food', status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, created_by TEXT NOT NULL)")
  raw.exec("CREATE TABLE admin_audit (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, event TEXT NOT NULL, created_at INTEGER NOT NULL)")
  raw.close()
  const db = openDatabase(path)
  try {
    const companyCols = db.prepare('PRAGMA table_info(companies)').all().map(row => row.name)
    const auditCols = db.prepare('PRAGMA table_info(admin_audit)').all().map(row => row.name)
    assert.ok(companyCols.includes('setup_status'))
    assert.ok(companyCols.includes('request_key'))
    assert.ok(auditCols.includes('details_json'))
    const versions = db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version)
    assert.deepEqual(versions, Array.from({ length: 26 }, (_, index) => index + 1))
    assert.doesNotThrow(() => db.prepare('SELECT * FROM company_settings').all())
    assert.deepEqual(db.prepare('SELECT * FROM company_branding').all(), [])
  } finally { db.close() }
})

test('production requires explicit trusted proxy IP; untrusted clients cannot spoof X-Real-IP', () => {
  const env = {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://planora.example',
    MFA_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  }
  assert.throws(() => readConfig(env), /AUTH_TRUSTED_PROXY_IP/)
  const configured = readConfig({ ...env, AUTH_TRUSTED_PROXY_IP: '127.0.0.1' })
  const user = '203.0.113.40'
  assert.equal(requestIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-real-ip': user } }, configured), user)
  assert.equal(requestIp({ socket: { remoteAddress: '10.0.0.2' }, headers: { 'x-real-ip': user } }, configured), '10.0.0.2')
  assert.throws(() => readConfig({ ...env, AUTH_TRUSTED_PROXY_IP: 'banana' }), /IP address/)
  // API rate limiting can only be disabled for the E2E test server.
  assert.throws(() => readConfig({ ...env, AUTH_TRUSTED_PROXY_IP: '127.0.0.1', API_RATE_LIMIT_DISABLED: '1' }),
    /only allowed when NODE_ENV=test/)
  assert.equal(readConfig({ ...env, NODE_ENV: 'test', API_RATE_LIMIT_DISABLED: '1' }).apiRateLimitDisabled, true)
  assert.equal(readConfig({ ...env, NODE_ENV: 'test' }).apiRateLimitDisabled, false)
})

