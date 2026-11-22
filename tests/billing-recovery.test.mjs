import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { changeSubscription, accessForCompany, billingOverview, expireSubscriptions } from '../server/subscriptions.mjs'
import { grantRecoveryGrace, queueRecoveryNotices } from '../server/billing-recovery.mjs'
function fixture() {
  const db=openDatabase(':memory:')
  const now=Date.UTC(2026,10,20,12)
  const owner=randomUUID(),viewer=randomUUID(),companyId=randomUUID()
  const insert=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  insert.run(owner,'r-owner@example.test','unused','superadmin','owner',now,now)
  insert.run(viewer,'r-viewer@example.test','unused','superadmin','viewer',now,now)
  db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(companyId,'Recovery Restaurant','recovery-restaurant',now,owner)
  return {db,now,owner:{id:owner},viewer:{id:viewer},companyId}
}
const DAY=86400000
test('recovery reminders are durable and deduplicated; no fake delivery',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  assert.equal(queueRecoveryNotices(f.db,f.now+12*DAY),1)
  assert.equal(queueRecoveryNotices(f.db,f.now+12*DAY),0)
  const notice=f.db.prepare('SELECT kind,status FROM billing_recovery_notices').get()
  assert.equal(notice.kind,'expiry_soon')
  assert.equal(notice.status,'queued')
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_invoices').get().n,0)
  f.db.close()
})
test('recovery queue skips distant subscriptions and includes the exact three-day deadline',()=>{
  const f=fixture()
  try {
    changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
    assert.equal(queueRecoveryNotices(f.db,f.now),0)
    assert.equal(queueRecoveryNotices(f.db,f.now+11*DAY-1),0)
    assert.equal(queueRecoveryNotices(f.db,f.now+11*DAY),1)
    assert.equal(queueRecoveryNotices(f.db,f.now+11*DAY),0)
    assert.equal(f.db.prepare('SELECT kind FROM billing_recovery_notices').get().kind,'expiry_soon')
  } finally { f.db.close() }
})

test('owner can grant one seven-day recovery window; access expires at exact boundary',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  const body={companyId:f.companyId,days:7,idempotencyKey:randomUUID()}
  const at=f.now+14*DAY+1000
  assert.equal(accessForCompany(f.db,f.companyId,at).canWrite,false)
  const result=grantRecoveryGrace(f.db,f.owner,body,null,at)
  assert.equal(result.graceUntil,f.now+21*DAY)
  assert.deepEqual(grantRecoveryGrace(f.db,f.owner,body,null,at+3),result)
  assert.equal(accessForCompany(f.db,f.companyId,at).status,'grace')
  assert.equal(billingOverview(f.db,{now:at}).summary.inRecovery,1)
  assert.equal(expireSubscriptions(f.db,at),0)
  assert.equal(billingOverview(f.db,{now:f.now+21*DAY}).summary.inRecovery,0)
  assert.equal(accessForCompany(f.db,f.companyId,f.now+21*DAY).canWrite,false)
  assert.equal(expireSubscriptions(f.db,f.now+21*DAY),1)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM billing_events WHERE event=?').get('subscription.grace_extended').n,1)
  f.db.close()
})
test('recovery cannot be granted twice, after cancellation or from demoted owner',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const body={companyId:f.companyId,days:7,idempotencyKey:randomUUID()}
  assert.equal(grantRecoveryGrace(f.db,f.viewer,body,null,f.now).error,'FORBIDDEN')
  assert.ok(grantRecoveryGrace(f.db,f.owner,body,null,f.now).graceUntil)
  assert.equal(grantRecoveryGrace(f.db,f.owner,{...body,idempotencyKey:randomUUID()},null,f.now).error,'GRACE_ALREADY_GRANTED')
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'cancel',idempotencyKey:randomUUID()},null,f.now+1)
  assert.equal(grantRecoveryGrace(f.db,f.owner,{...body,idempotencyKey:randomUUID()},null,f.now+2).error,'SUBSCRIPTION_CANCELED')
  f.db.close()
})
test('expiration transitions enqueue suspended notice only once, preserve company',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  assert.equal(expireSubscriptions(f.db,f.now+14*DAY),1)
  assert.equal(queueRecoveryNotices(f.db,f.now+14*DAY),1)
  assert.equal(queueRecoveryNotices(f.db,f.now+14*DAY),0)
  assert.equal(f.db.prepare('SELECT status FROM companies WHERE id=?').get(f.companyId).status,'active')
  assert.equal(f.db.prepare('SELECT kind FROM billing_recovery_notices').get().kind,'access_suspended')
  f.db.close()
})
test('a suspension after an extension creates a new notice for the new deadline',()=>{
  const f=fixture()
  try {
    changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
    const firstDeadline=f.now+14*DAY
    assert.equal(expireSubscriptions(f.db,firstDeadline),1)
    assert.equal(queueRecoveryNotices(f.db,firstDeadline),1)
    assert.equal(queueRecoveryNotices(f.db,firstDeadline),0)
    assert.equal(grantRecoveryGrace(f.db,f.owner,{companyId:f.companyId,days:7,idempotencyKey:randomUUID()},null,firstDeadline+1000).graceUntil,firstDeadline+7*DAY)
    assert.equal(expireSubscriptions(f.db,firstDeadline+7*DAY),1)
    assert.equal(queueRecoveryNotices(f.db,firstDeadline+7*DAY),1)
    assert.equal(queueRecoveryNotices(f.db,firstDeadline+7*DAY),0)
    const notices=f.db.prepare("SELECT period_end FROM billing_recovery_notices WHERE company_id=? AND kind='access_suspended' ORDER BY period_end").all(f.companyId)
    assert.deepEqual(notices.map(row=>row.period_end),[firstDeadline,firstDeadline+7*DAY])
  } finally { f.db.close() }
})
test('a legacy notice recorded after the extended deadline is not duplicated on upgrade',()=>{
  const f=fixture()
  try {
    changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
    const deadline=f.now+14*DAY, extended=deadline+7*DAY
    assert.equal(grantRecoveryGrace(f.db,f.owner,{companyId:f.companyId,days:7,idempotencyKey:randomUUID()},null,f.now).graceUntil,extended)
    expireSubscriptions(f.db,extended)
    f.db.prepare("INSERT INTO billing_recovery_notices(id,company_id,kind,period_end,created_at,status) VALUES(?,?,'access_suspended',?,?,'queued')")
      .run(randomUUID(),f.companyId,deadline,extended)
    assert.equal(queueRecoveryNotices(f.db,extended+1),0)
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM billing_recovery_notices WHERE company_id=? AND kind='access_suspended'").get(f.companyId).n,1)
  } finally { f.db.close() }
})
test('Financeiro recovery counter spans pages and excludes inactive companies',()=>{
  const f=fixture()
  const other=randomUUID()
  f.db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
    .run(other,'Other Store','other-store',f.now+1,f.owner.id)
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  changeSubscription(f.db,f.owner,{companyId:other,planCode:'core',action:'trial',idempotencyKey:randomUUID()},null,f.now+8*DAY)
  const at=f.now+14*DAY+1000
  assert.ok(grantRecoveryGrace(f.db,f.owner,{companyId:f.companyId,days:7,idempotencyKey:randomUUID()},null,at).graceUntil)
  const page=billingOverview(f.db,{now:at,page:1,limit:1})
  assert.equal(page.total,2)
  assert.equal(page.companies[0].id,other)
  assert.equal(page.summary.inRecovery,1)
  assert.equal(page.summary.accessibleCompanies,2)
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(f.companyId)
  assert.equal(billingOverview(f.db,{now:at,page:2,limit:1}).summary.inRecovery,0)
  f.db.close()
})

test('recovery action is tightly validated and cannot renew very old trials',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'trial',idempotencyKey:randomUUID()},null,f.now)
  const body={companyId:f.companyId,days:7,idempotencyKey:randomUUID()}
  assert.equal(grantRecoveryGrace(f.db,f.owner,{...body,days:365},null,f.now).error,'INVALID_RECOVERY')
  assert.equal(grantRecoveryGrace(f.db,f.owner,body,null,f.now+22*DAY).error,'RECOVERY_WINDOW_CLOSED')
  assert.equal(grantRecoveryGrace(f.db,f.owner,{...body,companyId:randomUUID()},null,f.now).error,'SUBSCRIPTION_NOT_FOUND')
  f.db.close()
})

