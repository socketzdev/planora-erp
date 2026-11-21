import { createHash, randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { requireBillingOwner } from './billing-authorization.mjs'
import { listBillingPlans, findAssignablePlan } from './billing-plans.mjs'
import { notifyBillingEvent } from './notifications.mjs'
export { PLAN_CATALOG } from './plan-catalog.mjs'

// Prices are integer centavos. Annual billing charges ten monthly installments
// worth of service at once; displaying the annual equivalent must say so.

const DAY = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PLAN_CODE = /^[a-z][a-z0-9-]{2,23}$/
const ACTIONS = new Set(['trial', 'courtesy', 'cancel', 'suspend'])

function recordEvent(db, companyId, actorId, event, details, now) {
  const id = randomUUID()
  db.prepare('INSERT INTO billing_events (id,company_id,actor_id,event,details_json,created_at) VALUES (?,?,?,?,?,?)')
    .run(id, companyId, actorId, event, JSON.stringify(details), now)
  notifyBillingEvent(db, id, event, now)
}

function effective(row, now) {
  if (!row) return {
    planCode: null, source: null, status: 'unassigned',
    endsAt: null, canWrite: false,
  }
  const endsAt = row.period_end
  const ended = Number.isFinite(endsAt) && now >= endsAt
  const canceled = row.status === 'canceled'
  const suspended = row.status === 'suspended'
  const grace = ended && Number.isFinite(row.grace_until) && now < row.grace_until &&
    ['trialing', 'active', 'past_due'].includes(row.status)
  const live = !canceled && !suspended && (!ended || grace) &&
    ['trialing', 'active', 'past_due'].includes(row.status)
  const status = canceled ? 'canceled'
    : suspended || (ended && !grace) ? 'suspended'
    : grace ? 'grace' : row.status
  return {
    planCode: row.plan_code,
    source: row.source,
    status,
    endsAt,
    graceUntil: row.grace_until ?? null,
    contract: row.plan_version_id ? { versionId:row.plan_version_id, monthlyCents:row.monthly_cents ?? null,
      annualCents:row.annual_cents ?? null, maxUsers:row.max_users ?? null,
      maxTerminals:row.max_terminals ?? null, locations:row.locations ?? null } : null,
    canWrite: Boolean(live),
  }
}

// Future Food mutations must explicitly check this per tenant inside their
// write transaction. Superadmin, billing, exports and recovery stay accessible.
export function accessForCompany(db, companyId, now = Date.now()) {
  const company = db.prepare('SELECT status FROM companies WHERE id=?').get(companyId)
  if (!company || company.status !== 'active') return {
    ...effective(null, now), status: company ? 'company_inactive' : 'unassigned',
  }
  const row = db.prepare('SELECT b.*,v.monthly_cents,v.annual_cents,v.max_users,v.max_terminals,v.locations FROM billing_subscriptions b JOIN billing_plan_versions v ON v.id=b.plan_version_id WHERE b.company_id=?').get(companyId)
  return effective(row, now)
}

function rowForCompany(db, companyId) {
  return db.prepare('SELECT b.*,v.monthly_cents,v.annual_cents,v.max_users,v.max_terminals,v.locations ' +
    'FROM billing_subscriptions b JOIN billing_plan_versions v ON v.id=b.plan_version_id ' +
    'WHERE b.company_id=?').get(companyId)
}

function validBody(body) {
  return body && !Array.isArray(body) && typeof body === 'object' &&
    typeof body.companyId === 'string' && UUID.test(body.companyId) &&
    typeof body.planCode === 'string' && PLAN_CODE.test(body.planCode) &&
    typeof body.action === 'string' && ACTIONS.has(body.action) &&
    typeof body.idempotencyKey === 'string' && UUID.test(body.idempotencyKey) &&
    Object.keys(body).every(key =>
      ['companyId', 'planCode', 'action', 'idempotencyKey'].includes(key))
}

function saveAction(db, body, fingerprint, now) {
  const response = {subscription: effective(rowForCompany(db, body.companyId), now)}
  db.prepare('INSERT INTO billing_actions(id,company_id,fingerprint,response_json,created_at) VALUES (?,?,?,?,?)')
    .run(body.idempotencyKey, body.companyId, fingerprint, JSON.stringify(response), now)
  return response
}

export function changeSubscription(db, actor, body, config = null, now = Date.now()) {
  if (!validBody(body)) return {error:'INVALID_BILLING_ACTION'}
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([body.companyId, body.planCode, body.action])).digest('hex')
  return inTransaction(db, () => {
    // Recheck role, MFA and session inside the same SQLite write transaction,
    // preventing stale authorization from an HTTP request whose body arrived late.
    const denied = requireBillingOwner(db, actor, config, now)
    if (denied) return {error:denied}
    const priorAction = db.prepare('SELECT fingerprint,response_json FROM billing_actions WHERE id=?')
      .get(body.idempotencyKey)
    if (priorAction) return priorAction.fingerprint === fingerprint
      ? JSON.parse(priorAction.response_json)
      : {error:'IDEMPOTENCY_CONFLICT'}
    const company = db.prepare('SELECT id,status FROM companies WHERE id=?').get(body.companyId)
    if (!company) return {error:'COMPANY_NOT_FOUND'}
    const previous = rowForCompany(db, body.companyId)
    if (previous?.source === 'gateway') return {error:'GATEWAY_MANAGED'}
    if (body.action === 'suspend') {
      if (!previous || previous.plan_code !== body.planCode) return {error:'SUBSCRIPTION_NOT_FOUND'}
      if (company.status !== 'active' || !effective(previous, now).canWrite)
        return {error:'SUBSCRIPTION_NOT_SUSPENDABLE'}
      db.prepare("UPDATE billing_subscriptions SET status='suspended',updated_at=?,updated_by=? WHERE company_id=?")
        .run(now, actor.id, body.companyId)
      recordEvent(db, body.companyId, actor.id, 'subscription.suspended_manually', {
        planCode: previous.plan_code, previousStatus: previous.status, endsAt: previous.period_end,
      }, now)
      return saveAction(db, body, fingerprint, now)
    }
    if (body.action === 'trial' && db.prepare(
      "SELECT 1 FROM billing_events WHERE company_id=? AND event='subscription.trial_started' LIMIT 1"
    ).get(body.companyId)) return {error:'TRIAL_ALREADY_USED'}
    if (body.action === 'trial' && effective(previous, now).canWrite)
      return { error: 'LICENSE_ALREADY_ACTIVE' }
    if (body.action === 'cancel' && (!previous || previous.plan_code !== body.planCode))
      return {error:'SUBSCRIPTION_NOT_FOUND'}
    if (body.action === 'cancel' && previous.status === 'canceled')
      return {error:'SUBSCRIPTION_CANCELED'}
    const planVersionId = body.action === 'cancel' ? previous.plan_version_id :
      findAssignablePlan(db,body.planCode)?.id
    if (!planVersionId) return {error:'INVALID_BILLING_ACTION'}
    const status = body.action === 'trial' ? 'trialing'
      : body.action === 'courtesy' ? 'active' : 'canceled'
    const source = body.action === 'trial' ? 'trial'
      : body.action === 'courtesy' ? 'courtesy' : previous.source
    const expires = body.action === 'cancel' ? now
      : now + (body.action === 'trial' ? 14 : 30) * DAY
    db.prepare(
      'INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,grace_until,created_at,updated_at,updated_by) ' +
      'VALUES(?,?,?,?,?,?,NULL,?,?,?) ' +
      'ON CONFLICT(company_id) DO UPDATE SET plan_code=excluded.plan_code,plan_version_id=excluded.plan_version_id,' +
      'status=excluded.status,source=excluded.source,period_end=excluded.period_end,grace_until=NULL,' +
      'updated_at=excluded.updated_at,updated_by=excluded.updated_by'
    ).run(body.companyId, body.planCode, planVersionId, status, source, expires, now, now, actor.id)
    const event = body.action === 'trial' ? 'subscription.trial_started'
      : body.action === 'courtesy' ? 'subscription.courtesy_granted' : 'subscription.canceled'
    recordEvent(db, body.companyId, actor.id, event, {
      planCode: body.planCode, source, endsAt: expires,
    }, now)
    return saveAction(db, body, fingerprint, now)
  })
}

// Expiry runs periodically, but the entitlement check calculates expiry even
// when this scheduler is down. A failed worker never grants expired privileges.
export function expireSubscriptions(db, now = Date.now()) {
  return inTransaction(db, () => {
    const expired = db.prepare(
      "SELECT company_id,plan_code FROM billing_subscriptions " +
      "WHERE status IN ('trialing','active','past_due') AND " +
      "(period_end <= ? AND (grace_until IS NULL OR grace_until <= ?))"
    ).all(now, now)
    const update = db.prepare(
      "UPDATE billing_subscriptions SET status='suspended',updated_at=? " +
      "WHERE company_id=? AND status IN ('trialing','active','past_due')"
    )
    let count = 0
    for (const row of expired) {
      if (update.run(now,row.company_id).changes === 1) {
        recordEvent(db,row.company_id,null,'subscription.expired',{planCode:row.plan_code},now)
        count++
      }
    }
    return count
  })
}

export function billingOverview(db, {now=Date.now(),page=1,limit=25,search=''}={}) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 ||
    !Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
    typeof search !== 'string' || search.length > 100 || /[\x00-\x1f\x7f]/.test(search))
    return {error:'INVALID_FILTER'}
  const escaped = '%' + search.replace(/[\\%_]/g, ch=>'\\'+ch) + '%'
  const where = search ? "WHERE c.name LIKE ? ESCAPE '\\' COLLATE NOCASE" : ''
  const args = search ? [escaped] : []
  const total = db.prepare('SELECT COUNT(*) AS total FROM companies c ' + where).get(...args).total
  const pages = Math.max(1,Math.ceil(total/limit))
  const safePage = Math.min(page,pages)
  const rows = db.prepare(
    'SELECT c.id,c.name,c.status AS company_status,b.plan_code,b.plan_version_id,b.source,b.status,b.period_end,b.grace_until,' +
    'v.monthly_cents,v.annual_cents,v.max_users,v.max_terminals,v.locations ' +
    'FROM companies c LEFT JOIN billing_subscriptions b ON b.company_id=c.id ' +
    'LEFT JOIN billing_plan_versions v ON v.id=b.plan_version_id ' + where +
    ' ORDER BY c.created_at DESC,c.id DESC LIMIT ? OFFSET ?'
  ).all(...args,limit,(safePage-1)*limit)
  // Aggregate on the database side: reading the full subscription table into
  // JavaScript would make the Financeiro summary O(tenants) in API memory.
  // Keep the expressions aligned with effective(), including expiry boundaries,
  // grace periods, canceled licenses and inactive companies.
  const summary = db.prepare(`
    SELECT COUNT(*) AS totalCompanies,
      COALESCE(SUM(CASE WHEN c.status='active'
        AND b.status IN ('trialing','active','past_due')
        AND (b.period_end > ? OR b.grace_until > ?)
        THEN 1 ELSE 0 END),0) AS accessibleCompanies,
      COALESCE(SUM(CASE WHEN b.status='trialing' AND b.period_end > ?
        THEN 1 ELSE 0 END),0) AS trialing,
      COALESCE(SUM(CASE WHEN c.status='active' AND (
        (b.status='past_due' AND b.period_end > ?)
        OR (b.status IN ('trialing','active','past_due')
          AND b.period_end <= ? AND b.grace_until > ?))
        THEN 1 ELSE 0 END),0) AS inRecovery,
      COALESCE(SUM(CASE WHEN b.status='suspended'
        OR (b.status IN ('trialing','active','past_due')
          AND b.period_end <= ? AND (b.grace_until IS NULL OR b.grace_until <= ?))
        THEN 1 ELSE 0 END),0) AS suspended
    FROM companies c
    LEFT JOIN billing_subscriptions b ON b.company_id=c.id
  `).get(now,now,now,now,now,now,now,now)
  return {
    plans: listBillingPlans(db),
    summary: {
      ...summary,
      // Only settled provider invoices can contribute to financial KPIs.
      // Provider billing has not been connected, so no invented MRR.
      paidMrrCents: 0, paymentsConfigured: false,
    },
    companies: rows.map(row=>({
      id:row.id,name:row.name,companyStatus:row.company_status,
      subscription:row.company_status === 'active'
        ? effective(row.plan_code?row:null,now)
        : { ...effective(row.plan_code?row:null,now), status:'company_inactive', canWrite:false },
    })),
    total,page:safePage,limit,pages,
  }
}

