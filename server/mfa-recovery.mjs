// Two-person MFA recovery (#67).
//
// A single shell operator must never be able to switch off MFA alone.
// Three separate steps, by two different people plus the shell:
//
//  1. CREATE (CLI only): a shell operator opens a request for a target
//     account, naming the requesting Superadmin. Nothing is disabled.
//  2. APPROVE (HTTP, Superadmin only): a DIFFERENT Superadmin approves,
//     re-authenticating with password + MFA factor, after a minimum wait
//     (MFA_RECOVERY_MIN_WAIT_MS, default 15 min) and within 24 h of
//     creation. The approver must differ from both the requester and the
//     target.
//  3. EXECUTE (CLI only): a shell operator executes the approved request.
//     MFA is cleared, recovery codes deleted, all sessions revoked.
//
// Every step writes an auth_audit event. There is no Superadmin UI for
// approval (API + CLI only). Self-service disable
// (POST /api/auth/mfa/disable) is untouched.
import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { audit, revokeAllSessions } from './store.mjs'
import { verifyCurrentPassword, requireSensitiveFactor } from './http-session.mjs'
import { invalidateOwnerPlatformInvitations } from './platform-invitations.mjs'

export const MFA_RECOVERY_EXPIRY_MS = 24 * 60 * 60 * 1000
export const MFA_RECOVERY_DEFAULT_MIN_WAIT_MS = 15 * 60 * 1000

export function recoveryMinWaitMs(config) {
  const value = config?.mfaRecoveryMinWaitMs
  return Number.isSafeInteger(value) && value >= 0 ? value : MFA_RECOVERY_DEFAULT_MIN_WAIT_MS
}

export function publicMfaRecoveryRequest(row) {
  if (!row) return null
  return {
    id: row.id,
    targetUserId: row.target_user_id,
    targetEmail: row.target_email ?? null,
    requestedBy: row.requested_by,
    requestedByEmail: row.requested_by_email ?? null,
    reason: row.reason ?? null,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    approvedAt: row.approved_at ?? null,
    approvedBy: row.approved_by ?? null,
    approvedByEmail: row.approved_by_email ?? null,
    executedAt: row.executed_at ?? null,
    executedBy: row.executed_by ?? null,
  }
}

function requestRow(db, id) {
  return db.prepare(
    'SELECT r.*, t.email AS target_email, q.email AS requested_by_email, a.email AS approved_by_email ' +
    'FROM mfa_recovery_requests r ' +
    'JOIN users t ON t.id = r.target_user_id ' +
    'JOIN users q ON q.id = r.requested_by ' +
    'LEFT JOIN users a ON a.id = r.approved_by WHERE r.id = ?'
  ).get(id)
}

export function createMfaRecoveryRequest(db, { targetUserId, requestedBy, reason = null, now = Date.now() }) {
  const id = randomUUID()
  inTransaction(db, () => {
    db.prepare(
      'INSERT INTO mfa_recovery_requests(id, target_user_id, requested_by, reason, status, created_at, expires_at) ' +
      'VALUES (?, ?, ?, ?, \'pending\', ?, ?)'
    ).run(id, targetUserId, requestedBy, reason, now, now + MFA_RECOVERY_EXPIRY_MS)
    audit(db, 'auth.mfa_recovery_requested', targetUserId,
      { details: { requestId: id, requestedBy } })
  })
  return publicMfaRecoveryRequest(requestRow(db, id))
}

export function listMfaRecoveryRequests(db) {
  const rows = db.prepare(
    'SELECT r.*, t.email AS target_email, q.email AS requested_by_email, a.email AS approved_by_email ' +
    'FROM mfa_recovery_requests r ' +
    'JOIN users t ON t.id = r.target_user_id ' +
    'JOIN users q ON q.id = r.requested_by ' +
    'LEFT JOIN users a ON a.id = r.approved_by ORDER BY r.created_at DESC, r.id DESC'
  ).all()
  return rows.map(publicMfaRecoveryRequest)
}

export function getMfaRecoveryRequest(db, id) {
  return publicMfaRecoveryRequest(requestRow(db, id))
}

function expireIfStale(db, row, now) {
  if (row.status === 'pending' && now > row.expires_at) {
    db.prepare("UPDATE mfa_recovery_requests SET status = 'expired' WHERE id = ?").run(row.id)
    audit(db, 'auth.mfa_recovery_expired', row.target_user_id, { details: { requestId: row.id } })
    return { ...row, status: 'expired' }
  }
  return row
}

// Step 2: approval by a second Superadmin. Password + MFA re-authentication
// happen here (verifyCurrentPassword / requireSensitiveFactor audit their
// own failures). State is re-checked inside the write transaction so a
// concurrent approval or cancellation cannot slip through.
export async function approveMfaRecoveryRequest(db, req, config, { id, approver, body, now = Date.now() }) {
  let row = requestRow(db, id)
  if (!row) return { error: 'MFA_RECOVERY_NOT_FOUND' }
  row = expireIfStale(db, row, now)
  if (row.status !== 'pending') return { error: 'MFA_RECOVERY_NOT_PENDING' }
  if (now - row.created_at < recoveryMinWaitMs(config)) return { error: 'MFA_RECOVERY_TOO_SOON' }
  if (approver.id === row.requested_by) return { error: 'MFA_RECOVERY_SAME_APPROVER' }
  if (approver.id === row.target_user_id) return { error: 'MFA_RECOVERY_SELF_APPROVAL' }
  await verifyCurrentPassword(db, req, body, approver, config)
  requireSensitiveFactor(db, req, approver, body.code, config)
  return inTransaction(db, () => {
    const latest = requestRow(db, id)
    if (!latest || latest.status !== 'pending') return { error: 'MFA_RECOVERY_NOT_PENDING' }
    db.prepare('UPDATE mfa_recovery_requests SET status = \'approved\', approved_at = ?, approved_by = ? WHERE id = ?')
      .run(now, approver.id, id)
    audit(db, 'auth.mfa_recovery_approved', latest.target_user_id,
      { details: { requestId: id, approvedBy: approver.id } })
    return { request: publicMfaRecoveryRequest(requestRow(db, id)) }
  })
}

export function cancelMfaRecoveryRequest(db, { id, actorId, now = Date.now() }) {
  return inTransaction(db, () => {
    let row = requestRow(db, id)
    if (!row) return { error: 'MFA_RECOVERY_NOT_FOUND' }
    row = expireIfStale(db, row, now)
    if (row.status !== 'pending' && row.status !== 'approved') return { error: 'MFA_RECOVERY_NOT_PENDING' }
    db.prepare("UPDATE mfa_recovery_requests SET status = 'cancelled' WHERE id = ?").run(id)
    audit(db, 'auth.mfa_recovery_cancelled', row.target_user_id,
      { details: { requestId: id, cancelledBy: actorId } })
    return { request: publicMfaRecoveryRequest(requestRow(db, id)) }
  })
}

// Step 3: shell execution of an approved request. Clears MFA, deletes
// recovery codes and revokes every session of the target account.
export function executeMfaRecoveryRequest(db, { id, now = Date.now() }) {
  return inTransaction(db, () => {
    let row = requestRow(db, id)
    if (!row) return { error: 'MFA_RECOVERY_NOT_FOUND' }
    row = expireIfStale(db, row, now)
    if (row.status !== 'approved') return { error: 'MFA_RECOVERY_NOT_APPROVED' }
    const target = db.prepare('SELECT role, platform_role FROM users WHERE id = ?').get(row.target_user_id)
    db.prepare(`UPDATE users SET mfa_secret_cipher = NULL, mfa_pending_cipher = NULL,
      mfa_pending_until = NULL, mfa_last_step = -1 WHERE id = ?`).run(row.target_user_id)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(row.target_user_id)
    revokeAllSessions(db, row.target_user_id)
    if (target?.role === 'superadmin' && target.platform_role === 'owner' &&
        invalidateOwnerPlatformInvitations(db, row.target_user_id, null, 'operator_mfa_reset') > 0)
      audit(db, 'auth.platform_invites_invalidated_by_operator', row.target_user_id)
    db.prepare("UPDATE mfa_recovery_requests SET status = 'executed', executed_at = ?, executed_by = 'shell-operator' WHERE id = ?")
      .run(now, id)
    audit(db, 'auth.mfa_recovery_executed', row.target_user_id,
      { details: { requestId: id } })
    return { executed: true, request: publicMfaRecoveryRequest(requestRow(db, id)) }
  })
}
