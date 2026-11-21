import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { queueRecoveryNotices } from '../server/billing-recovery.mjs'
import {
  PLAN_CATALOG, accessForCompany, billingOverview, changeSubscription, expireSubscriptions,
} from '../server/subscriptions.mjs'

function fixture() {
  const db = openDatabase(':memory:')
  const now = Date.UTC(2026, 10, 20, 12)
  const owner = randomUUID(), viewer = randomUUID(), companyId = randomUUID(), companyB = randomUUID()
  const insertUser = db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insertUser.run(owner, 'billing-owner@example.test', 'unused', 'superadmin', 'owner', now, now)
  insertUser.run(viewer, 'billing-viewer@example.test', 'unused', 'superadmin', 'viewer', now, now)
  const insertCompany = db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
  insertCompany.run(companyId, 'Restaurante Alfa', 'billing-alfa', now, owner)
  insertCompany.run(companyB, 'Restaurante Beta', 'billing-beta', now, owner)
  return { db, now, owner: {id:owner}, viewer: {id:viewer}, companyId, companyB }
}

test('billing schema is additive and plans have deterministic integer-cent prices', () => {
  const f = fixture()
  assert.equal(f.db.prepare('SELECT version FROM schema_migrations WHERE version=13').get().version,13)
  assert.deepEqual(PLAN_CATALOG.map(p => [p.code,p.monthlyCents,p.annualCents]),
    [['core',7990,79900],['pro',14990,149900],['prime',24990,249900]])
  f.db.close()
})

test('unknown company is never licensed; company flags stay independent', () => {
  const f=fixture()
  assert.equal(accessForCompany(f.db,f.companyId,f.now).canWrite,false)
  assert.equal(accessForCompany(f.db,randomUUID(),f.now).canWrite,false)
  f.db.close()
})

test('one-time 14-day trial changes entitlement without changing company status',()=>{
  const f=fixture(), key=randomUUID()
  const r=changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:key},null,f.now)
  assert.equal(r.subscription.status,'trialing')
  assert.equal(r.subscription.endsAt,f.now+14*86400000)
  assert.equal(accessForCompany(f.db,f.companyId,f.now+1000).canWrite,true)
  assert.equal(accessForCompany(f.db,f.companyId,f.now+14*86400000+1).canWrite,false)
  assert.equal(f.db.prepare('SELECT status FROM companies WHERE id=?').get(f.companyId).status,'active')
  const replay=changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:key},null,f.now+5000)
  assert.deepEqual(replay,r)
  f.db.close()
})

test('cannot restart trial by switching plans or keys',()=>{
  const f=fixture()
  assert.ok(changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now).subscription)
  const result=changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'prime',action:'trial',idempotencyKey:randomUUID()},null,f.now+1000)
  assert.equal(result.error,'TRIAL_ALREADY_USED')
  f.db.close()
})

test('complimentary license does not fabricate payment receipts or MRR',()=>{
  const f=fixture()
  const result=changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'prime',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  assert.equal(result.subscription.source,'courtesy')
  assert.equal(accessForCompany(f.db,f.companyId,f.now+86400000).canWrite,true)
  const overview=billingOverview(f.db,{now:f.now})
  assert.equal(overview.summary.paidMrrCents,0)
  assert.equal(overview.summary.accessibleCompanies,1)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM billing_invoices').get().total,0)
  f.db.close()
})

test('only active platform owner may alter subscriptions',()=>{
  const f=fixture()
  const body={companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:randomUUID()}
  assert.equal(changeSubscription(f.db,f.viewer,body,null,f.now).error,'FORBIDDEN')
  f.db.prepare('UPDATE users SET active=0 WHERE id=?').run(f.owner.id)
  assert.equal(changeSubscription(f.db,f.owner,body,null,f.now).error,'UNAUTHENTICATED')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM billing_subscriptions').get().total,0)
  f.db.close()
})

test('invalid payloads fail closed and never fall back to cross-company licenses',()=>{
  const f=fixture()
  const bad={companyId:randomUUID(),planCode:'core',action:'courtesy',idempotencyKey:randomUUID()}
  assert.equal(changeSubscription(f.db,f.owner,bad,null,f.now).error,'COMPANY_NOT_FOUND')
  assert.equal(changeSubscription(f.db,f.owner,{...bad,companyId:f.companyId,planCode:'invalid'},null,f.now).error,'INVALID_BILLING_ACTION')
  assert.equal(changeSubscription(f.db,f.owner,{...bad,companyId:f.companyId,idempotencyKey:'bad'},null,f.now).error,'INVALID_BILLING_ACTION')
  f.db.close()
})

test('same idempotency key used with different intent conflicts',()=>{
  const f=fixture(), idempotencyKey=randomUUID()
  const a={companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey}
  assert.ok(changeSubscription(f.db,f.owner,a,null,f.now).subscription)
  assert.equal(changeSubscription(f.db,f.owner,{...a,action:'courtesy'},null,f.now).error,'IDEMPOTENCY_CONFLICT')
  f.db.close()
})

test('expiry sweep is idempotent, preserves tenant data, and removes write entitlement',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  const expiredAt=f.now+14*86400000+1
  assert.equal(expireSubscriptions(f.db,expiredAt),1)
  assert.equal(expireSubscriptions(f.db,expiredAt),0)
  assert.equal(accessForCompany(f.db,f.companyId,expiredAt).status,'suspended')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM companies').get().total,2)
  assert.equal(f.db.prepare("SELECT COUNT(*) AS total FROM billing_events WHERE event='subscription.expired'").get().total,1)
  f.db.close()
})

test('cancellation disables paid operations immediately and keeps company',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const r=changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'cancel',idempotencyKey:randomUUID()},null,f.now+100)
  assert.equal(r.subscription.status,'canceled')
  assert.equal(accessForCompany(f.db,f.companyId,f.now+101).canWrite,false)
  assert.equal(f.db.prepare('SELECT status FROM companies WHERE id=?').get(f.companyId).status,'active')
  f.db.close()
})

test('overview summary counts expired, grace, paid-due and inactive licenses at exact boundaries',()=>{
  const f=fixture()
  const day=86400000
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  changeSubscription(f.db,f.owner,{companyId:f.companyB,planCode:'pro',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const first=billingOverview(f.db,{now:f.now,limit:1})
  assert.equal(first.summary.totalCompanies,2)
  assert.equal(first.summary.accessibleCompanies,2)
  assert.equal(first.summary.trialing,1)
  assert.equal(first.summary.suspended,0)
  const expired=billingOverview(f.db,{now:f.now+14*day,limit:1})
  assert.equal(expired.summary.accessibleCompanies,1)
  assert.equal(expired.summary.trialing,0)
  assert.equal(expired.summary.suspended,1)
  f.db.prepare("UPDATE billing_subscriptions SET grace_until=? WHERE company_id=?")
    .run(f.now+21*day,f.companyId)
  const recovered=billingOverview(f.db,{now:f.now+14*day,limit:1})
  assert.equal(recovered.summary.accessibleCompanies,2)
  assert.equal(recovered.summary.inRecovery,1)
  assert.equal(recovered.summary.suspended,0)
  const expiredGrace=billingOverview(f.db,{now:f.now+21*day,limit:1})
  assert.equal(expiredGrace.summary.inRecovery,0)
  assert.equal(expiredGrace.summary.suspended,1)
  f.db.close()
})
test('billing listing reports subscriptions and missing licenses without imaginary revenue',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const overview=billingOverview(f.db,{now:f.now,limit:10})
  assert.equal(overview.total,2)
  assert.equal(overview.companies.length,2)
  assert.equal(overview.companies.find(c=>c.id===f.companyId).subscription.planCode,'pro')
  assert.equal(overview.companies.find(c=>c.id===f.companyB).subscription.status,'unassigned')
  assert.equal(overview.summary.paidMrrCents,0)
  f.db.close()
})

test('manual suspension preserves license terms, prevents writes and is idempotent', t => {
  const {db, now, owner, viewer, companyId, companyB} = fixture()
  t.after(() => db.close())
  const body = {companyId, planCode:'pro', action:'suspend', idempotencyKey:randomUUID()}
  const initial = changeSubscription(db, owner, {...body, action:'trial', idempotencyKey:randomUUID()}, null, now).subscription
  assert.equal(changeSubscription(db, viewer, body, null, now + 1).error, 'FORBIDDEN')
  assert.equal(changeSubscription(db, owner, {...body, companyId:companyB}, null, now + 1).error, 'SUBSCRIPTION_NOT_FOUND')
  assert.equal(changeSubscription(db, owner, {...body, planCode:'core'}, null, now + 1).error, 'SUBSCRIPTION_NOT_FOUND')
  const suspended = changeSubscription(db, owner, body, null, now + 2)
  assert.deepEqual(suspended.subscription, {...initial, status:'suspended', canWrite:false})
  assert.deepEqual(changeSubscription(db, owner, body, null, now + 3), suspended)
  assert.equal(changeSubscription(db, owner, {...body, idempotencyKey:randomUUID()}, null, now + 3).error,
    'SUBSCRIPTION_NOT_SUSPENDABLE')
  assert.equal(accessForCompany(db, companyId, now + 3).canWrite, false)
  assert.equal(db.prepare('SELECT status FROM companies WHERE id=?').get(companyId).status, 'active')
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM billing_events WHERE event='subscription.suspended_manually'").get().total, 1)
  assert.equal(queueRecoveryNotices(db, now + 3), 0)
})

test('manual suspension respects company status, expiry and payment provider ownership', t => {
  const {db, now, owner, companyId} = fixture()
  t.after(() => db.close())
  const body = {companyId, planCode:'core', action:'suspend', idempotencyKey:randomUUID()}
  const trial = changeSubscription(db, owner, {...body, action:'trial', idempotencyKey:randomUUID()}, null, now)
  db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(companyId)
  assert.equal(changeSubscription(db, owner, body, null, now + 1).error, 'SUBSCRIPTION_NOT_SUSPENDABLE')
  db.prepare("UPDATE companies SET status='active' WHERE id=?").run(companyId)
  assert.equal(changeSubscription(db, owner, body, null, trial.subscription.endsAt).error, 'SUBSCRIPTION_NOT_SUSPENDABLE')
  db.prepare("UPDATE billing_subscriptions SET source='gateway' WHERE company_id=?").run(companyId)
  assert.equal(changeSubscription(db, owner, body, null, now + 2).error, 'GATEWAY_MANAGED')
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM billing_events WHERE event='subscription.suspended_manually'").get().total, 0)
})
