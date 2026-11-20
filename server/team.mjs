import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { normalizeEmail, pruneExpiredInvitations, platformWriteAllowed, sessionIsActive } from './store.mjs'
import { tenantContext, validCompanyId } from './tenancy.mjs'
import { normalizeWhatsappPhone, whatsappEnabled } from './whatsapp.mjs'

export const TEAM_ROLES = Object.freeze(['owner','manager','waiter','cashier','viewer'])
const INVITE_ROLES = new Set(['owner','manager','waiter','cashier'])
const INVITE_TTL_MS = 48 * 60 * 60 * 1000
const OTP_TTL_MS = 5 * 60 * 1000
const OTP_WINDOW_MS = 60 * 60 * 1000

function effectiveRole(row) {
  return row.permission === 'owner' ? 'owner' : row.tenant_role
}
function activeCompany(db, companyId) {
  if (!validCompanyId(companyId)) return false
  return Boolean(db.prepare("SELECT id FROM companies WHERE id = ? AND status = 'active'").get(companyId))
}
export function teamActor(db, user, companyId, admin = false) {
  if (!activeCompany(db, companyId)) return null
  // Recheck the stored global role and active status on every call. Request-level
  // authorization is not enough when an actor was captured before a role change.
  if (admin) {
    const permitted = db.prepare("SELECT 1 FROM users WHERE id=? AND role='superadmin' AND active=1").get(user.id)
    return permitted ? { companyId, userId: user.id, role: 'superadmin', requireMfa: Boolean(user.requireMfa), sessionToken: user.sessionToken } : null
  }
  const tenant = tenantContext(db, user, companyId)
  if (!tenant || !['owner','manager'].includes(tenant.role)) return null
  return { companyId, userId: user.id, role: tenant.role, sessionToken: user.sessionToken }
}
function manageable(actorRole, targetRole) {
  if (actorRole === 'superadmin') return TEAM_ROLES.includes(targetRole)
  if (actorRole === 'owner') return ['manager','waiter','cashier','viewer'].includes(targetRole)
  if (actorRole === 'manager') return ['waiter'...[truncated]