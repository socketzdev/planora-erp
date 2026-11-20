import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../server/db.mjs'
import { saveBillingPlan, archiveBillingPlan, listBillingPlans } from '../server/billing-plans.mjs'
import { changeSubscription, accessForCompany, billingOverview } from '../server/subscriptions.mjs'
function fixture() {
  const db=openDatabase(':memory:'),now=Date.UTC(2026,10,20,12)
  const owner=randomUUID(),viewer=randomUUID(),companyId=randomUUID(),companyB=randomUUID()
  const u=db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)')
  u.run(owner,'p-owner@example.test','unused','superadmin','owner',now,now)
  u.run(viewer,'p-viewer@example.test','unused','superadmin','viewer',now,now)
  const c=db.prepare('INSERT INTO companies(id,name,slug,created_at,created_by) VALUES(?,?,?,?,?)')
  c.run(companyId,'Store A','store-a',now,owner)
  c.run(companyB,'Store B','store-b',now,owner)
  return {db,now,owner:{id:owner},viewer:{id:viewer},companyId,companyB}
}
const form=(code='custom')=>({
  code,name:'Plano Personalizado',monthlyCents:19990,annualCents:199900,
  maxUsers:8,maxTerminals:2,locations:1,features:['PDV planejado','Relatórios essenciais'],
})
test('v15 seeds three editable default plans with one immutable version each',()=>{
  const f=fixture(),plans=listBillingPlans(f.db)
  assert.equal(f.db.prepare('SELECT version FROM schema_migrations WHERE version=15').get().version,15)
  assert.deepEqual(plans.map(p=>[p.code,p.version,p.archived]),
    [['core',1,false],['pro',1,false],['prime',1,false]])
  assert.equal(plans[1].monthlyCents,14990)
  f.db.close()
})
test('creating a plan safely supports a new commercial code and assignment',()=>{
  const f=fixture()
  const out=saveBillingPlan(f.db,f.owner,form(),null,f.now)
  assert.equal(out.plan.version,1)
  assert.equal(listBillingPlans(f.db).length,4)
  const granted=changeSubscription(f.db,f.owner,{
    companyId:f.companyId,planCode:'custom',action:'trial',idempotencyKey:randomUUID()
  },null,f.now)
  assert.equal(granted.subscription.planCode,'custom')
  assert.equal(accessForCompany(f.db,f.companyId,f.now).canWrite,true)
  f.db.close()
})
test('license action and its idempotent replay return the complete versioned contract',()=>{
  const f=fixture(), idempotencyKey=randomUUID()
  const body={companyId:f.companyId,planCode:'pro',action:'courtesy',idempotencyKey}
  const first=changeSubscription(f.db,f.owner,body,null,f.now)
  const replay=changeSubscription(f.db,f.owner,body,null,f.now+1000)
  assert.deepEqual(replay,first)
  assert.deepEqual(first.subscription.contract,{
    versionId:first.subscription.contract.versionId,
    monthlyCents:14990,annualCents:149900,
    maxUsers:15,maxTerminals:3,locations:1,
  })
  assert.deepEqual(first.subscription.contract,
    accessForCompany(f.db,f.companyId,f.now).contract)
  f.db.close()
})
test('edits create new versions while existing subscription retains price and limits',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'pro',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const original=f.db.prepare('SELECT plan_version_id FROM billing_subscriptions WHERE company_id=?').get(f.companyId).plan_version_id
  const pro=listBillingPlans(f.db).find(p=>p.code==='pro')
  const altered={...pro,monthlyCents:18990,annualCents:189900,maxUsers:20,expectedVersion:1}
  delete altered.archived;delete altered.version;delete altered.releaseState
  const changed=saveBillingPlan(f.db,f.owner,altered,null,f.now+1000)
  assert.equal(changed.plan.version,2)
  assert.equal(changed.plan.monthlyCents,18990)
  const historic=f.db.prepare('SELECT monthly_cents,max_users FROM billing_plan_versions WHERE id=?').get(original)
  assert.equal(historic.monthly_cents,14990)
  assert.equal(historic.max_users,15)
  assert.equal(f.db.prepare('SELECT plan_version_id FROM billing_subscriptions WHERE company_id=?').get(f.companyId).plan_version_id,original)
  assert.equal(accessForCompany(f.db,f.companyId,f.now).contract.monthlyCents,14990)
  changeSubscription(f.db,f.owner,{companyId:f.companyB,planCode:'pro',action:'courtesy',idempotencyKey:randomUUID()},null,f.now+1000)
  assert.equal(accessForCompany(f.db,f.companyB,f.now+1000).contract.monthlyCents,18990)
  f.db.close()
})
test('stale updates reject, archive preserves old contracts and rejects fresh signups',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{companyId:f.companyId,planCode:'prime',action:'courtesy',idempotencyKey:randomUUID()},null,f.now)
  const prime=listBillingPlans(f.db).find(p=>p.code==='prime')
  const edit={...form('prime'),expectedVersion:2}
  assert.equal(saveBillingPlan(f.db,f.owner,edit,null,f.now).error,'PLAN_VERSION_CONFLICT')
  assert.deepEqual(archiveBillingPlan(f.db,f.owner,'prime',prime.version,null,f.now),{archived:true,code:'prime'})
  assert.equal(listBillingPlans(f.db).find(p=>p.code==='prime').archived,true)
  assert.equal(accessForCompany(f.db,f.companyId,f.now).canWrite,true)
  assert.equal(changeSubscription(f.db,f.owner,{companyId:f.companyB,planCode:'prime',action:'trial',idempotencyKey:randomUUID()},null,f.now).error,'INVALID_BILLING_ACTION')
  assert.equal(archiveBillingPlan(f.db,f.owner,'prime',1,null,f.now).error,'PLAN_ARCHIVED')
  f.db.close()
})
test('owner gate prevents write by reader and disabled users; plan validation is strict',()=>{
  const f=fixture()
  assert.equal(saveBillingPlan(f.db,f.viewer,form(),null,f.now).error,'FORBIDDEN')
  assert.equal(archiveBillingPlan(f.db,f.viewer,'core',1,null,f.now).error,'FORBIDDEN')
  assert.equal(saveBillingPlan(f.db,f.owner,{...form(),monthlyCents:0},null,f.now).error,'INVALID_PLAN')
  assert.equal(saveBillingPlan(f.db,f.owner,{...form(),features:['ok','ok']},null,f.now).error,'INVALID_PLAN')
  assert.equal(saveBillingPlan(f.db,f.owner,{...form(),unknown:'x'},null,f.now).error,'INVALID_PLAN')
  f.db.prepare('UPDATE users SET active=0 WHERE id=?').run(f.owner.id)
  assert.equal(saveBillingPlan(f.db,f.owner,form(),null,f.now).error,'UNAUTHENTICATED')
  assert.equal(listBillingPlans(f.db).length,3)
  f.db.close()
})
test('cannot archive the final active plan; all versions preserve integer-cent figures',()=>{
  const f=fixture()
  assert.equal(archiveBillingPlan(f.db,f.owner,'core',1,null,f.now).archived,true)
  assert.equal(archiveBillingPlan(f.db,f.owner,'pro',1,null,f.now).archived,true)
  assert.equal(archiveBillingPlan(f.db,f.owner,'prime',1,null,f.now).error,'LAST_PLAN')
  assert.equal(listBillingPlans(f.db).filter(p=>!p.archived).length,1)
  f.db.close()
})


test('billing overview never displays a writable license for inactive companies',()=>{
  const f=fixture()
  changeSubscription(f.db,f.owner,{
    companyId:f.companyId,planCode:'core',action:'courtesy',idempotencyKey:randomUUID(),
  },null,f.now)
  f.db.prepare("UPDATE companies SET status='inactive' WHERE id=?").run(f.companyId)
  assert.equal(accessForCompany(f.db,f.companyId,f.now).canWrite,false)
  const overview=billingOverview(f.db,{now:f.now})
  const row=overview.companies.find(c=>c.id===f.companyId)
  assert.equal(row.subscription.canWrite,false)
  assert.equal(row.subscription.status,'company_inactive')
  f.db.close()
})
