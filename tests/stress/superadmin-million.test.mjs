/**
 * Deterministic Superadmin stress/property suite.
 *
 * Important: 1_300_000 checks != 1_300_000 browser journeys or security audits.
 * One equality assertion is counted as one verification. Fuzzing focuses on
 * invalid/untrusted inputs, authorization and non-existent tenant IDs.
 * Run separately: npm run test:stress
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../../server/db.mjs'
import { validCompanyId, tenantContext } from '../../server/tenancy.mjs'
import { teamActor } from '../../server/team.mjs'
import { workspaceStatus } from '../../server/provisioning.mjs'
import { createCompany, updateCompanyStatus, listCompanyActivity } from '../../server/admin.mjs'

let checks = 0
function verify(actual, expected, group, input) {
  assert.equal(actual, expected, group + ': case ' + input)
  checks++
}
function candidate(index) {
  return '00000000-0000-4000-8000-' + index.toString(16).padStart(12, '0')
}
function withDatabase(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const id = randomUUID()
  const now = Date.now()
  db.prepare("INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at) VALUES(?,?,?,'superadmin',?,?)")
    .run(id, 'stress-admin@example.test', 'stress-only-not-a-password', now, now)
  return { db, actor: { id }, now }
}

test('300,000 UUID grammar checks: accept v4/variant8 and reject hostile mutation', () => {
  for (let i = 1; i <= 150_000; i++) {
    const id = candidate(i)
    verify(validCompanyId(id), true, 'valid uuid', i)
    verify(validCompanyId(id.slice(0, -1) + 'x'), false, 'invalid hex', i)
  }
})

test('300,000 validation checks: invalid phone cannot enter company insert or update', t => {
  const { db, actor } = withDatabase(t)
  const created = createCompany(db, actor, { name: 'Stress Store' })
  assert.ok(created.company)
  const id = created.company.id
  const before = db.prepare('SELECT COUNT(*) AS n FROM companies').get().n
  for (let i = 0; i < 150_000; i++) {
    const phone = '(17)9' + String(i).padStart(7, '0') + 'x'
    verify(createCompany(db, actor, { name: 'Stress Store', phone }).error,
      'INVALID_PHONE', 'invalid inserted phone', i)
    verify(updateCompanyStatus(db, actor, id, { phone }).error,
      'INVALID_PHONE', 'invalid changed phone', i)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM companies').get().n, before)
  assert.equal(db.prepare('SELECT phone FROM companies WHERE id=?').get(id).phone, null)
})

test('200,000 mass assignment/idempotency/status probes reject fields without writes', t => {
  const { db, actor } = withDatabase(t)
  const company = createCompany(db, actor, { name: 'Field Integrity' }).company
  const audited = db.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n
  for (let i = 0; i < 100_000; i++) {
    verify(updateCompanyStatus(db, actor, company.id, {
      status: 'inactive', ['tenant_' + i]: 'forbidden',
    }).error, 'INVALID_INPUT', 'mass assignment', i)
    verify(createCompany(db, actor, {
      name: 'Field Integrity', idempotencyKey: 'invalid-key-' + i,
    }).error, 'INVALID_IDEMPOTENCY_KEY', 'invalid idempotency', i)
  }
  assert.equal(db.prepare('SELECT status FROM companies WHERE id=?').get(company.id).status, 'active')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM admin_audit').get().n, audited)
})

test('200,000 invalid identifier probes cannot access tenants, teams, workspaces or audit', t => {
  const { db, actor } = withDatabase(t)
  const params = new URLSearchParams('page=1&limit=10')
  for (let i = 0; i < 50_000; i++) {
    const forged = candidate(i + 1).slice(0, -1) + '!'
    verify(tenantContext(db, actor, forged), null, 'tenant route rejection', i)
    verify(teamActor(db, actor, forged, true), null, 'team route rejection', i)
    verify(workspaceStatus(db, forged), null, 'workspace route rejection', i)
    verify(listCompanyActivity(db, forged, params).error,
      'COMPANY_NOT_FOUND', 'audit route rejection', i)
  }
})

test('200,000 syntactically valid but non-existent tenant IDs must not leak data', t => {
  const { db, actor } = withDatabase(t)
  for (let i = 1; i <= 100_000; i++) {
    const id = candidate(i)
    verify(tenantContext(db, actor, id), null, 'valid unassigned tenant ID', i)
    verify(teamActor(db, actor, id, true), null, 'valid missing admin team', i)
  }
})

test('100,000 company/user authorization combinations enforce membership and active state', t => {
  const { db, actor, now } = withDatabase(t)
  const companies = [], users = []
  const insertCompany = db.prepare(
    "INSERT INTO companies(id,name,slug,status,created_at,created_by) VALUES(?,?,?,?,?,?)")
  const insertUser = db.prepare(
    "INSERT INTO users(id,email,password_hash,active,created_at,password_changed_at) VALUES(?,?,?,?,?,?)")
  const insertMember = db.prepare(
    "INSERT INTO company_memberships(company_id,user_id,permission,tenant_role,created_at) VALUES(?,?,'owner','owner',?)")
  for (let i = 0; i < 16; i++) {
    const id = randomUUID(), userId = randomUUID()
    const companyActive = i % 5 !== 0
    const userActive = i % 4 !== 0
    const hasMembership = i % 7 !== 0
    insertCompany.run(id, 'Tenant ' + i, 'tenant-' + i, companyActive ? 'active' : 'inactive', now, actor.id)
    insertUser.run(userId, 'owner-' + i + '@example.test', 'not-a-login-hash',
      userActive ? 1 : 0, now, now)
    if (hasMembership) insertMember.run(id, userId, now)
    companies.push({ id, active: companyActive })
    users.push({ id: userId, active: userActive, member: hasMembership })
  }
  for (let i = 0; i < 100_000; i++) {
    const u = i % 16
    const c = (i * 7 + Math.floor(i / 16)) % 16
    const expected = u === c && companies[c].active && users[u].active && users[u].member
    verify(tenantContext(db, { id: users[u].id }, companies[c].id) !== null,
      expected, 'cross-tenant membership', i)
  }
  assert.equal(tenantContext(db, actor, companies[1].id), null,
    'global Superadmin cannot bypass tenant membership')
})

test('stress verification accounting is exact', () => {
  assert.equal(checks, 1_300_000, 'never report unexecuted cases')
  console.log('PLANORA_SUPERADMIN_STRESS_VERIFICATIONS=' + checks)
})
