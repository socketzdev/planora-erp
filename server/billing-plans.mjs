import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { requireBillingOwner } from './billing-authorization.mjs'
import { notifyBillingEvent } from './notifications.mjs'

const CODE = /^[a-z][a-z0-9-]{2,23}$/
function normalized(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const allowed = ['code','name','monthlyCents','annualCents','maxUsers','maxTerminals','locations','features','expectedVersion']
  if (Object.keys(input).some(key => !allowed.includes(key))) return null
  const {code,name,monthlyCents,annualCents,maxUsers,maxTerminals,locations,features} = input
  if (typeof code !== 'string' || !CODE.test(code)) return null
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 50 ||
    /[\x00-\x1f\x7f]/.test(name)) return null
  if (![monthlyCents,annualCents].every(n => Number.isSafeInteger(n) && n >= 500 && n <= 1_000_000) ||
    annualCents < monthlyCents * 6 || annualCents > monthlyCents * 12) return null
  if (!Number.isSafeInteger(maxUsers) || maxUsers < 1 || maxUsers > 500 ||
    !Number.isSafeInteger(maxTerminals) || maxTerminals < 1 || maxTerminals > 100 ||
    !Number.isSafeInteger(locations) || locations < 1 || locations > 25) return null
  if (!Array.isArray(features) || features.length < 1 || features.length > 12 ||
    !features.every(s => typeof s === 'string' && s.trim().length >= 2 &&
      s.trim().length <= 100 && !/[\x00-\x1f\x7f]/.test(s))) return null
  const cleanedFeatures = features.map(s=>s.trim())
  if (new Set(cleanedFeatures.map(s=>s.toLowerCase())).size !== cleanedFeatures.length) return null
  return {code, name:name.trim(),monthlyCents,annualCents,maxUsers,maxTerminals,locations,
    features:cleanedFeatures}
}

function auditPlan(db, actorId, code, event, details, now) {
  const last = db.prepare('SELECT MAX(created_at) AS stamp FROM admin_audit').get().stamp ?? 0
  const created = Math.max(now,last+1)
  const id = randomUUID()
  db.prepare('INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(id,actorId,'billing_plan',code,event,JSON.stringify(details),created)
  notifyBillingEvent(db, id, event, created)
}

function present(row) {
  return {
    code:row.code,name:row.name,monthlyCents:row.monthly_cents,
    annualCents:row.annual_cents,maxUsers:row.max_users,
    maxTerminals:row.max_terminals,locations:row.locations,
    features:JSON.parse(row.features_json),releaseState:'planned_food',
    version:row.version,archived:row.archived_at !== null,
  }
}

export function listBillingPlans(db) {
  const rows = db.prepare(
    'SELECT p.code,p.name,p.archived_at,v.version,v.monthly_cents,v.annual_cents,' +
    'v.max_users,v.max_terminals,v.locations,v.features_json ' +
    'FROM billing_plans p JOIN billing_plan_versions v ON v.code=p.code AND v.version=p.current_version ' +
    "ORDER BY CASE p.code WHEN 'core' THEN 0 WHEN 'pro' THEN 1 WHEN 'prime' THEN 2 ELSE 3 END, p.created_at,p.code"
  ).all()
  return rows.map(present)
}

export function findAssignablePlan(db, code) {
  if (typeof code !== 'string' || !CODE.test(code)) return null
  return db.prepare(
    'SELECT v.id,v.version FROM billing_plans p ' +
    'JOIN billing_plan_versions v ON v.code=p.code AND v.version=p.current_version ' +
    'WHERE p.code=? AND p.archived_at IS NULL'
  ).get(code) ?? null
}

// create and update require the full commercial specification, never a patch to
// a historical version. The subscription's plan_version_id stays unchanged.
export function saveBillingPlan(db, actor, raw, config=null, now=Date.now()) {
  const plan=normalized(raw)
  if (!plan) return {error:'INVALID_PLAN'}
  const isUpdate=raw.expectedVersion !== undefined
  if (isUpdate && (!Number.isSafeInteger(raw.expectedVersion) || raw.expectedVersion < 1))
    return {error:'INVALID_PLAN'}
  return inTransaction(db, () => {
    const denied=requireBillingOwner(db,actor,config,now)
    if (denied) return {error:denied}
    const old=db.prepare('SELECT current_version,archived_at FROM billing_plans WHERE code=?').get(plan.code)
    if (isUpdate && !old) return {error:'PLAN_NOT_FOUND'}
    if (!isUpdate && old) return {error:'PLAN_EXISTS'}
    if (old?.archived_at !== null && old !== undefined) return {error:'PLAN_ARCHIVED'}
    if (isUpdate && old.current_version !== raw.expectedVersion) return {error:'PLAN_VERSION_CONFLICT'}
    const version=isUpdate ? old.current_version+1 : 1
    if (!isUpdate) {
      db.prepare('INSERT INTO billing_plans(code,name,current_version,created_at,updated_at) VALUES(?,?,1,?,?)')
        .run(plan.code,plan.name,now,now)
    }
    db.prepare(
      'INSERT INTO billing_plan_versions(code,version,monthly_cents,annual_cents,max_users,max_terminals,locations,features_json,created_at) ' +
      'VALUES(?,?,?,?,?,?,?,?,?)'
    ).run(plan.code,version,plan.monthlyCents,plan.annualCents,
      plan.maxUsers,plan.maxTerminals,plan.locations,JSON.stringify(plan.features),now)
    if (isUpdate) db.prepare('UPDATE billing_plans SET name=?,current_version=?,updated_at=? WHERE code=?')
      .run(plan.name,version,now,plan.code)
    auditPlan(db,actor.id,plan.code,isUpdate?'billing_plan.updated':'billing_plan.created',{
      version,previousVersion:isUpdate?old.current_version:null,
      monthlyCents:plan.monthlyCents,annualCents:plan.annualCents,
    },now)
    return {plan: listBillingPlans(db).find(p=>p.code===plan.code)}
  })
}

export function archiveBillingPlan(db, actor, code, expectedVersion, config=null, now=Date.now()) {
  if (typeof code !== 'string' || !CODE.test(code) ||
    !Number.isSafeInteger(expectedVersion) || expectedVersion < 1)
    return {error:'INVALID_PLAN'}
  return inTransaction(db,()=>{
    const denied=requireBillingOwner(db,actor,config,now)
    if (denied) return {error:denied}
    const row=db.prepare('SELECT current_version,archived_at FROM billing_plans WHERE code=?').get(code)
    if (!row) return {error:'PLAN_NOT_FOUND'}
    if (row.archived_at !== null) return {error:'PLAN_ARCHIVED'}
    if (row.current_version !== expectedVersion) return {error:'PLAN_VERSION_CONFLICT'}
    if (db.prepare('SELECT COUNT(*) AS n FROM billing_plans WHERE archived_at IS NULL').get().n<=1)
      return {error:'LAST_PLAN'}
    db.prepare('UPDATE billing_plans SET archived_at=?,updated_at=? WHERE code=?')
      .run(now,now,code)
    auditPlan(db,actor.id,code,'billing_plan.archived',{version:expectedVersion},now)
    return {archived:true,code}
  })
}
