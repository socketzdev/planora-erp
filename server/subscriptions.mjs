import { createHash, randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { sessionIsActive } from './store.mjs'

// Prices are integer centavos. Annual billing charges ten monthly installments
// worth of service at once; displaying the annual equivalent must say so.
export const PLAN_CATALOG = Object.freeze([
  Object.freeze({
    code: 'core', name: 'Core', monthlyCents: 7990, annualCents: 79900,
    maxUsers: 4, maxTerminals: 1, locations: 1,
    features: ['Mesas e comandas', 'PDV e caixa', 'Impressão de comandas',
      'Equipe com permissões', 'Relatórios essenciais', 'Pedidos sem comissão da plataforma'],
    releaseState: 'planned_food',
  }),
  Object.freeze({
    code: 'pro', name: 'Pro', monthlyCents: 14990, annualCents: 149900,
    maxUsers: 15, maxTerminals: 3, locations: 1,
    features: ['Tudo do Core', 'Gestão de estoque', 'Relatórios avançados',
      'Clientes e CRM', 'Automação de rotinas', 'Suporte prioritário'],
    releaseState: 'planned_food',
  }),
  Object.freeze({
    code: 'prime', name: 'Prime', monthlyCents: 24990, annualCents: 249900,
    maxUsers: 40, maxTerminals: 8, locations: 1,
    features: ['Tudo do Pro', 'Análises gerenciais ampliadas',
      'Automação avançada', 'Integrações sob disponibilidade',
      'Auditoria estendida', 'Atendimento prioritário ampliado'],
    releaseState: 'planned_food',
  }),
])

const DAY = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PLAN_CODES = new Set(PLAN_CATALOG.map(plan => plan.code))
const ACTIONS = new Set(['trial', 'courtesy', 'cancel'])

function recordEvent(db, companyId, actorId, event, details, now) {
  db.prepare('INSERT INTO billing_events (id,company_id,actor_id,event,details_json,created_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), companyId, actorId, event, JSON.stringify(details), now)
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
  const grace = row.source === 'gateway' && ended &&
    Number.isFinite(row.grace_until) && now < row.grace_until &&
    ['active', 'past_due'].includes(row.status)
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
  const row = db.prepare('SELECT * FROM billing_subscriptions WHERE company_id=?').get(companyId)
  return effective(row, now)
}

function ensureOwner(db, actor, config, now) {
  if (!actor || typeof actor.id !== 'string') return 'UNAUTHENTICATED'
  const current = db.prepare('SELECT active,role,platform_role,mfa_secret_cipher FROM users WHERE id=?').get(actor.id)
  if (!current || !current.active) return 'UNAUTHENTICATED'
  if (actor.sessionToken && !sessionIsActive(db, actor.sessionToken, actor.id, now))
    return 'UNAUTHENTICATED'
  if (current.role !== 'superadmin' || current.platform_role !== 'owner') return 'FORBIDDEN'
  if (config?.mode === 'production' && !current.mfa_secret_cipher)
    return 'MFA_ENROLLMENT_REQUIRED'
  return null
}

function rowForCompany(db, companyId) {
  return db.prepare('SELECT * FROM billing_subscriptions WHERE company_id=?').get(companyId)
}

function validBody(body) {
  return body && !Array.isArray(body) && typeof body === 'object' &&
    typeof body.companyId === 'string' && UUID.test(body.companyId) &&
    typeof body.planCode === 'string' && PLAN_CODES.has(body.planCode) &&
    typeof body.action === 'string' && ACTIONS.has(body.action) &&
    typeof body.idempotencyKey === 'string' && UUID.test(body.idempotencyKey) &&
    Object.keys(body).every(key =>
      ['companyId', 'planCode', 'action', 'idempotencyKey'].includes(key))
}

export function changeSubscription(db, actor, body, config = null, now = Date.now()) {
  if (!validBody(body)) return {error:'INVALID_BILLING_ACTION'}
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([body.companyId, body.planCode, body.action])).digest('hex')
  return inTransaction(db, () => {
    // Recheck role, MFA and session inside the same SQLite write transaction,
    // preventing stale authorization from an HTTP request whose body arrived late.
    const denied = ensureOwner(db, actor, config, now)
    if (denied) return {error:denied}
    const priorAction = db.prepare('SELECT fingerprint,response_json FROM billing_actions WHERE id=?')
      .get(body.idempotencyKey)
    if (priorAction) return priorAction.fingerprint === fingerprint
      ? JSON.parse(priorAction.response_json)
      : {error:'IDEMPOTENCY_CONFLICT'}
    const company = db.prepare('SELECT id FROM companies WHERE id=?').get(body.companyId)
    if (!company) return {error:'COMPANY_NOT_FOUND'}
    const previous = rowForCompany(db, body.companyId)
    if (previous?.source === 'gateway') return {error:'GATEWAY_MANAGED'}
    if (body.action === 'trial' && db.prepare(
      "SELECT 1 FROM billing_events WHERE company_id=? AND event='subscription.trial_started' LIMIT 1"
    ).get(body.companyId)) return {error:'TRIAL_ALREADY_USED'}
    if (body.action === 'cancel' && (!previous || previous.plan_code !== body.planCode))
      return {error:'SUBSCRIPTION_NOT_FOUND'}
    const status = body.action === 'trial' ? 'trialing'
      : body.action === 'courtesy' ? 'active' : 'canceled'
    const source = body.action === 'trial' ? 'trial'
      : body.action === 'courtesy' ? 'courtesy' : previous.source
    const expires = body.action === 'cancel' ? now
      : now + (body.action === 'trial' ? 14 : 30) * DAY
    db.prepare(
      'INSERT INTO billing_subscriptions(company_id,plan_code,status,source,period_end,grace_until,created_at,updated_at,updated_by) ' +
      'VALUES(?,?,?,?,?,NULL,?,?,?) ' +
      'ON CONFLICT(company_id) DO UPDATE SET plan_code=excluded.plan_code,status=excluded.status,' +
      'source=excluded.source,period_end=excluded.period_end,grace_until=NULL,' +
      'updated_at=excluded.updated_at,updated_by=excluded.updated_by'
    ).run(body.companyId, body.planCode, status, source, expires, now, now, actor.id)
    const event = body.action === 'trial' ? 'subscription.trial_started'
      : body.action === 'courtesy' ? 'subscription.courtesy_granted' : 'subscription.canceled'
    recordEvent(db, body.companyId, actor.id, event, {
      planCode: body.planCode, source, endsAt: expires,
    }, now)
    const response = {subscription: effective(rowForCompany(db,body.companyId),now)}
    db.prepare('INSERT INTO billing_actions(id,company_id,fingerprint,response_json,created_at) VALUES (?,?,?,?,?)')
      .run(body.idempotencyKey, body.companyId, fingerprint, JSON.stringify(response), now)
    return response
  })
}

// Expiry runs periodically, but the entitlement check calculates expiry even
// when this scheduler is down. A failed worker never grants expired privileges.
export function expireSubscriptions(db, now = Date.now()) {
  return inTransaction(db, () => {
    const expired = db.prepare(
      "SELECT company_id,plan_code FROM billing_subscriptions " +
      "WHERE status IN ('trialing','active','past_due') AND " +
      "(period_end <= ? AND (source IN ('trial','courtesy') OR grace_until IS NULL OR grace_until <= ?))"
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
    'SELECT c.id,c.name,c.status AS company_status,b.plan_code,b.source,b.status,b.period_end,b.grace_until ' +
    'FROM companies c LEFT JOIN billing_subscriptions b ON b.company_id=c.id ' + where +
    ' ORDER BY c.created_at DESC,c.id DESC LIMIT ? OFFSET ?'
  ).all(...args,limit,(safePage-1)*limit)
  const active = db.prepare(
    'SELECT b.*,c.status AS company_status FROM billing_subscriptions b JOIN companies c ON c.id=b.company_id'
  ).all()
  const accessibleCompanies = active.filter(row =>
    row.company_status === 'active' && effective(row,now).canWrite).length
  const trialing = active.filter(row => effective(row,now).status === 'trialing').length
  const suspended = active.filter(row => effective(row,now).status === 'suspended').length
  return {
    plans: PLAN_CATALOG,
    summary: {
      totalCompanies: db.prepare('SELECT COUNT(*) AS total FROM companies').get().total,
      accessibleCompanies, trialing, suspended,
      // Only settled provider invoices can contribute to financial KPIs.
      // Provider billing has not been connected, so no invented MRR.
      paidMrrCents: 0, paymentsConfigured: false,
    },
    companies: rows.map(row=>({
      id:row.id,name:row.name,companyStatus:row.company_status,
      subscription:effective(row.plan_code?row:null,now),
    })),
    total,page:safePage,limit,pages,
  }
}
