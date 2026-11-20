import { sessionIsActive } from './store.mjs'

// Shared gate for licensing and plan mutations. Always call inside BEGIN IMMEDIATE.
// The HTTP precheck is only a fast reject: the transaction check is authoritative.
export function requireBillingOwner(db, actor, config, now = Date.now()) {
  if (!actor || typeof actor.id !== 'string') return 'UNAUTHENTICATED'
  const row = db.prepare('SELECT active,role,platform_role,mfa_secret_cipher FROM users WHERE id=?').get(actor.id)
  if (!row || !row.active) return 'UNAUTHENTICATED'
  if (actor.sessionToken && !sessionIsActive(db, actor.sessionToken, actor.id, now))
    return 'UNAUTHENTICATED'
  if (row.role !== 'superadmin' || row.platform_role !== 'owner') return 'FORBIDDEN'
  if (config?.mode === 'production' && !row.mfa_secret_cipher) return 'MFA_ENROLLMENT_REQUIRED'
  return null
}
