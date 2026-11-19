import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { normalizeEmail, pruneExpiredInvitations } from './store.mjs'
import { tenantContext, validCompanyId } from './tenancy.mjs'

export const TEAM_ROLES = Object.freeze(['owner','manager','waiter','cashier','viewer'])
const INVITE_ROLES = new Set(['owner','manager','waiter','cashier'])
const INVITE_TTL_MS = 48 * 60 * 60 * 1000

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
    return permitted ? { companyId, userId: user.id, role: 'superadmin' } : null
  }
  const tenant = tenantContext(db, user, companyId)
  if (!tenant || !['owner','manager'].includes(tenant.role)) return null
  return { companyId, userId: user.id, role: tenant.role }
}
function manageable(actorRole, targetRole) {
  if (actorRole === 'superadmin') return TEAM_ROLES.includes(targetRole)
  if (actorRole === 'owner') return ['manager','waiter','cashier','viewer'].includes(targetRole)
  if (actorRole === 'manager') return ['waiter','cashier','viewer'].includes(targetRole)
  return false
}
function canAssign(actorRole, role) {
  return INVITE_ROLES.has(role) && manageable(actorRole, role)
}
function memberRow(db, companyId, userId) {
  return db.prepare(`
    SELECT m.user_id, m.permission, m.tenant_role, u.email, u.active
    FROM company_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.company_id = ? AND m.user_id = ?
  `).get(companyId, userId)
}
function memberRole(row) {
  return row ? effectiveRole(row) : null
}
function teamAudit(db, actorId, companyId, event, detail) {
  db.prepare(`
    INSERT INTO tenant_audit(id,company_id,actor_id,event,details_json,created_at)
    VALUES(?,?,?,?,?,?)
  `).run(randomUUID(), companyId, actorId, event, JSON.stringify(detail), Date.now())
}
export function listTeam(db, companyId) {
  const members = db.prepare(`
    SELECT m.user_id, m.permission, m.tenant_role, m.created_at, u.email, u.active
    FROM company_memberships m JOIN users u ON u.id=m.user_id
    WHERE m.company_id=? ORDER BY (m.permission='owner') DESC, u.email COLLATE NOCASE
  `).all(companyId).map(row => ({
    userId: row.user_id, email: row.email, role: memberRole(row),
    active: Boolean(row.active), createdAt: row.created_at,
  }))
  const invitations = db.prepare(`
    SELECT token_hash,email,tenant_role,created_at,expires_at
    FROM company_invitations
    WHERE company_id=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?
    ORDER BY created_at DESC, token_hash DESC
    LIMIT 100
  `).all(companyId, Date.now()).map(row => ({
    id: row.token_hash, email: row.email, role: row.tenant_role,
    createdAt: row.created_at, expiresAt: row.expires_at,
  }))
  return { members, invitations }
}

export function createInvitation(db, actor, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).sort().join(',') !== 'email,role') return { error:'INVALID_TEAM_INVITATION' }
  const email = normalizeEmail(body.email)
  const role = body.role
  if (!email || !canAssign(actor.role, role)) return { error:'INVALID_TEAM_INVITATION' }
  const now = Date.now()
  const token = randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(token).digest('hex')
  return inTransaction(db, () => {
    const fresh = teamActor(db, { id: actor.userId, role: actor.role }, actor.companyId, actor.role === 'superadmin')
    if (!fresh || fresh.role !== actor.role) return { error: 'TEAM_FORBIDDEN' }
    // Opportunistic cleanup also works when the application has little login traffic.
    pruneExpiredInvitations(db, now)
    const count = db.prepare('SELECT COUNT(*) AS n FROM company_invitations WHERE company_id=? AND created_at >= ?')
      .get(actor.companyId, now - 86400000).n
    if (count >= 50) return { error: 'INVITE_LIMIT' }
    const existing = db.prepare(`
      SELECT 1 FROM company_memberships m JOIN users u ON u.id=m.user_id
      WHERE m.company_id=? AND u.email=?
    `).get(actor.companyId, email)
    if (existing) return { error: 'ALREADY_MEMBER' }
    db.prepare(`UPDATE company_invitations SET revoked_at=?
      WHERE company_id=? AND email=? AND consumed_at IS NULL AND revoked_at IS NULL`)
      .run(now,actor.companyId,email)
    db.prepare(`INSERT INTO company_invitations
      (token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at)
      VALUES(?,?,?,?,?,?,?)`).run(hash,actor.companyId,email,role,actor.userId,now,now+INVITE_TTL_MS)
    teamAudit(db,actor.userId,actor.companyId,'team.invited',{email,role})
    return { invitation: { token, email, role, expiresAt: now+INVITE_TTL_MS } }
  })
}

export function invitationDetails(db, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const hash = createHash('sha256').update(token).digest('hex')
  const row = db.prepare(`
    SELECT i.email,i.tenant_role,i.expires_at,c.name
    FROM company_invitations i JOIN companies c ON c.id=i.company_id
    WHERE i.token_hash=? AND i.consumed_at IS NULL AND i.revoked_at IS NULL
      AND i.expires_at > ? AND c.status='active'
  `).get(hash,Date.now())
  return row ? { email:row.email, role:row.tenant_role, companyName:row.name, expiresAt:row.expires_at } : null
}

export function acceptInvitation(db, token, user, newPasswordHash) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { error: 'INVITE_UNAVAILABLE' }
  const hash = createHash('sha256').update(token).digest('hex')
  return inTransaction(db, () => {
    const now = Date.now()
    const invite = db.prepare(`
      SELECT i.*,c.status
      FROM company_invitations i JOIN companies c ON c.id=i.company_id
      WHERE i.token_hash=? AND i.consumed_at IS NULL AND i.revoked_at IS NULL
        AND i.expires_at > ? AND c.status='active'
    `).get(hash,now)
    if (!invite) return { error:'INVITE_UNAVAILABLE' }
    let account = user ? db.prepare('SELECT id,email,active FROM users WHERE id=? AND active=1').get(user.id) : null
    if (user && !account) return { error:'UNAUTHENTICATED' }
    if (account && account.email.toLowerCase() !== invite.email.toLowerCase()) return { error:'INVITE_EMAIL_MISMATCH' }
    if (!account) {
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(invite.email)) return { error:'INVITE_LOGIN_REQUIRED' }
      if (!newPasswordHash) return { error:'INVITE_PASSWORD_REQUIRED' }
      const id = randomUUID()
      db.prepare(`
        INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at)
        VALUES(?,?,?,'user',?,?)`).run(id,invite.email,newPasswordHash,now,now)
      account = { id, email:invite.email, active:1 }
    }
    if (memberRow(db,invite.company_id,account.id)) return { error:'ALREADY_MEMBER' }
    const updated = db.prepare(`
      UPDATE company_invitations SET consumed_at=?,accepted_by=?
      WHERE token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?
    `).run(now,account.id,hash,now)
    if (updated.changes !== 1) return { error:'INVITE_UNAVAILABLE' }
    db.prepare(`INSERT INTO company_memberships
      (company_id,user_id,permission,tenant_role,created_at)
      VALUES(?,?,?,?,?)`).run(invite.company_id,account.id,
        invite.tenant_role === 'owner' ? 'owner':'member',invite.tenant_role,now)
    teamAudit(db,account.id,invite.company_id,'team.joined',
      {userId:account.id,role:invite.tenant_role})
    return { companyId:invite.company_id, role:invite.tenant_role,
      email:account.email, registered:!user }
  })
}

export function changeMember(db, actor, userId, role) {
  if (!validCompanyId(userId)) return { error:'MEMBER_NOT_FOUND' }
  if (role !== null && !TEAM_ROLES.includes(role)) return { error:'INVALID_TEAM_ROLE' }
  return inTransaction(db, () => {
    const fresh = teamActor(db,{id:actor.userId,role:actor.role},actor.companyId,actor.role==='superadmin')
    if (!fresh || fresh.role!==actor.role) return {error:'TEAM_FORBIDDEN'}
    const previous = memberRow(db,actor.companyId,userId)
    if (!previous) return {error:'MEMBER_NOT_FOUND'}
    const oldRole = memberRole(previous)
    if (!manageable(actor.role,oldRole)) return {error:'TEAM_FORBIDDEN'}
    if (role !== null && !manageable(actor.role,role)) return {error:'TEAM_FORBIDDEN'}
    if (userId === actor.userId) return {error:'TEAM_SELF_CHANGE_FORBIDDEN'}
    const activeOwners = db.prepare(`SELECT COUNT(*) AS n FROM company_memberships m
      JOIN users u ON u.id=m.user_id
      WHERE m.company_id=? AND m.permission='owner' AND u.active=1`).get(actor.companyId).n
    // Never leave an active company without an active owner by removing the last one.
    if (oldRole === 'owner' && previous.active===1 && role !== 'owner' && activeOwners <= 1)
      return {error:'LAST_OWNER'}
    if (role === oldRole) return { changed:false }
    if (role === null) db.prepare('DELETE FROM company_memberships WHERE company_id=? AND user_id=?')
      .run(actor.companyId,userId)
    else db.prepare(`UPDATE company_memberships SET permission=?,tenant_role=?
      WHERE company_id=? AND user_id=?`).run(role==='owner'?'owner':'member',role,actor.companyId,userId)
    teamAudit(db,actor.userId,actor.companyId,role===null?'team.removed':'team.role_changed',
      {userId,previousRole:oldRole,...(role===null?{}:{role})})
    return { changed:true }
  })
}

export function cancelInvitation(db, actor, invitationId) {
  if (typeof invitationId!=='string' || !/^[a-f0-9]{64}$/i.test(invitationId)) return {error:'INVITE_UNAVAILABLE'}
  return inTransaction(db, () => {
    const fresh = teamActor(db,{id:actor.userId,role:actor.role},actor.companyId,actor.role==='superadmin')
    if (!fresh || fresh.role!==actor.role) return {error:'TEAM_FORBIDDEN'}
    const invite = db.prepare(`SELECT tenant_role,email FROM company_invitations
      WHERE token_hash=? AND company_id=? AND consumed_at IS NULL AND revoked_at IS NULL`)
      .get(invitationId,actor.companyId)
    if (!invite) return {error:'INVITE_UNAVAILABLE'}
    if (!manageable(actor.role,invite.tenant_role)) return {error:'TEAM_FORBIDDEN'}
    db.prepare('UPDATE company_invitations SET revoked_at=? WHERE token_hash=? AND company_id=?')
      .run(Date.now(),invitationId,actor.companyId)
    teamAudit(db,actor.userId,actor.companyId,'team.invite_revoked',{email:invite.email,role:invite.tenant_role})
    return {revoked:true}
  })
}
