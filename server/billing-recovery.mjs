import { createHash, randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { requireBillingOwner } from './billing-authorization.mjs'
import { notifyBillingEvent, notifyBillingRecovery } from './notifications.mjs'

const DAY_MS = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Future transport adapters may dispatch these messages after an explicit opt-in,
// but this module never claims delivery or sends customer communications.
export function queueRecoveryNotices(db, now = Date.now()) {
  return inTransaction(db, () => {
    const rows = db.prepare(
      "SELECT company_id,plan_code,status,source,period_end,grace_until " +
      "FROM billing_subscriptions WHERE status IN ('trialing','active','past_due','suspended') " +
      "AND period_end <= ?"
    ).all(now + 3 * DAY_MS)
    const insert = db.prepare(
      "INSERT OR IGNORE INTO billing_recovery_notices" +
      "(id,company_id,kind,period_end,created_at,status) VALUES(?,?,?,?,?,'queued')"
    )
    const legacySuspension = db.prepare(
      "SELECT 1 FROM billing_recovery_notices WHERE company_id=? AND kind='access_suspended' AND period_end=? AND created_at>=?"
    )
    let queued = 0
    for (const row of rows) {
      if (row.source === 'gateway' && row.status === 'active' && row.period_end < now) {
        // Future payment adapter must verify invoices before declaring 'past_due'.
        continue
      }
      const cutoff = row.grace_until ?? row.period_end
      // A manual suspension has its own event. Expiry notices start at the access deadline.
      if (row.status === 'suspended' && cutoff > now) continue
      const kind = cutoff <= now ? 'access_suspended' :
        row.period_end > now && row.period_end - now <= 3 * DAY_MS ? 'expiry_soon' :
        now >= row.period_end ? 'grace_period' : null
      if (!kind) continue
      const id = randomUUID()
      // Suspension may happen again after an owner grants a grace extension.
      // Deduplicate each suspension by its effective access deadline, while
      // expiry/grace notices remain tied to the original subscription period.
      const noticeDeadline = kind === 'access_suspended' ? cutoff : row.period_end
      // Older versions keyed even extended suspensions by the original period.
      // A notice created after the extended deadline already represents it.
      if (kind === 'access_suspended' && cutoff !== row.period_end &&
          legacySuspension.get(row.company_id, row.period_end, cutoff)) continue
      const changes = insert.run(id, row.company_id, kind, noticeDeadline, now).changes
      queued += changes
      if (changes) notifyBillingRecovery(db, id, kind, now)
    }
    return queued
  })
}

export function grantRecoveryGrace(db, actor, body, config = null, now = Date.now()) {
  if (!body || Array.isArray(body) || typeof body !== 'object' ||
    typeof body.companyId !== 'string' || !UUID.test(body.companyId) ||
    typeof body.idempotencyKey !== 'string' || !UUID.test(body.idempotencyKey) ||
    body.days !== 7 || Object.keys(body).some(key =>
      !['companyId','idempotencyKey','days'].includes(key))) {
    return {error:'INVALID_RECOVERY'}
  }
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(['recovery_grace',body.companyId,body.days])).digest('hex')
  return inTransaction(db, () => {
    const denied = requireBillingOwner(db, actor, config, now)
    if (denied) return {error:denied}
    const replay = db.prepare('SELECT fingerprint,response_json FROM billing_actions WHERE id=?')
      .get(body.idempotencyKey)
    if (replay) return replay.fingerprint === fingerprint ?
      JSON.parse(replay.response_json) : {error:'IDEMPOTENCY_CONFLICT'}
    const row = db.prepare('SELECT * FROM billing_subscriptions WHERE company_id=?').get(body.companyId)
    if (!row) return {error:'SUBSCRIPTION_NOT_FOUND'}
    if (row.source === 'gateway') return {error:'GATEWAY_MANAGED'}
    if (row.status === 'canceled') return {error:'SUBSCRIPTION_CANCELED'}
    if (row.grace_until !== null) return {error:'GRACE_ALREADY_GRANTED'}
    // Don't revive ancient trials. Admin can issue a new courtesy separately.
    if (now > row.period_end + 14 * DAY_MS) return {error:'RECOVERY_WINDOW_CLOSED'}
    const until = row.period_end + 7 * DAY_MS
    if (until <= now) return {error:'RECOVERY_WINDOW_CLOSED'}
    db.prepare(
      "UPDATE billing_subscriptions SET grace_until=?,status=?,updated_at=?,updated_by=? WHERE company_id=?"
    ).run(until,row.status==='suspended'?'active':row.status,now,actor.id,body.companyId)
    const eventId = randomUUID()
    db.prepare(
      'INSERT INTO billing_events(id,company_id,actor_id,event,details_json,created_at) VALUES(?,?,?,?,?,?)'
    ).run(eventId,body.companyId,actor.id,'subscription.grace_extended',
      JSON.stringify({days:7,until,oldStatus:row.status}),now)
    notifyBillingEvent(db, eventId, 'subscription.grace_extended', now)
    const response={graceUntil:until,companyId:body.companyId}
    db.prepare('INSERT INTO billing_actions(id,company_id,fingerprint,response_json,created_at) VALUES(?,?,?,?,?)')
      .run(body.idempotencyKey,body.companyId,fingerprint,JSON.stringify(response),now)
    return response
  })
}

