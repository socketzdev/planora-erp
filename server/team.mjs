import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { normalizeEmail, pruneExpiredInvitations, platformWriteAllowed, sessionIsActive } from './store.mjs'
import { tenantContext, validCompanyId } from './tenancy.mjs'
import { normalizeWhatsappPhone, whatsappEnabled } from './whatsapp.mjs'

export const TEAM_ROLES = Object.freeze(['owner','manager','waiter','cashier','courier','viewer'])
const INVITE_ROLES = new Set(['owner','manager','waiter','cashier','courier'])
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
  if (actorRole === 'owner') return ['manager','waiter','cashier','courier','viewer'].includes(targetRole)
  if (actorRole === 'manager') return ['waiter','cashier','courier','viewer'].includes(targetRole)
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

// Licensing does not grant tenant access; it only caps the number of membership
// seats. Unlicensed legacy workspaces retain their previous onboarding flow.
// Check again inside the invitation acceptance transaction to prevent races.
function companyUserLimitReached(db, companyId) {
  const contract = db.prepare(
    'SELECT v.max_users AS max_users FROM billing_subscriptions b ' +
    'JOIN billing_plan_versions v ON v.id=b.plan_version_id WHERE b.company_id=?'
  ).get(companyId)
  if (!contract) return false
  const seats = db.prepare('SELECT COUNT(*) AS count FROM company_memberships WHERE company_id=?')
    .get(companyId).count
  return seats >= contract.max_users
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
      Object.keys(body).some(key => !['email','role','phone'].includes(key)) ||
      !Object.hasOwn(body,'email') || !Object.hasOwn(body,'role')) return { error:'INVALID_TEAM_INVITATION' }
  const email = normalizeEmail(body.email)
  const role = body.role
  if (!email || !canAssign(actor.role, role)) return { error:'INVALID_TEAM_INVITATION' }
  const phone = body.phone === undefined ? null : normalizeWhatsappPhone(body.phone)
  if (body.phone !== undefined && (!phone || role !== 'owner' || actor.role !== 'superadmin'))
    return { error:'INVALID_TEAM_INVITATION' }
  const now = Date.now()
  const token = randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(token).digest('hex')
  return inTransaction(db, () => {
    if (actor.sessionToken !== undefined && !sessionIsActive(db, actor.sessionToken, actor.userId)) return { error: 'UNAUTHENTICATED' }
    const fresh = teamActor(db, { id: actor.userId, role: actor.role }, actor.companyId, actor.role === 'superadmin')
    if (!fresh || fresh.role !== actor.role ||
        (actor.role === 'superadmin' && !platformWriteAllowed(db, actor.userId, actor.requireMfa))) return { error: 'TEAM_FORBIDDEN' }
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
    if (companyUserLimitReached(db, actor.companyId)) return { error: 'LICENSE_USER_LIMIT' }
    db.prepare(`UPDATE company_invitations SET revoked_at=?
      WHERE company_id=? AND email=? AND consumed_at IS NULL AND revoked_at IS NULL`)
      .run(now,actor.companyId,email)
    db.prepare(`INSERT INTO company_invitations
      (token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at,owner_phone)
      VALUES(?,?,?,?,?,?,?,?)`).run(hash,actor.companyId,email,role,actor.userId,now,now+INVITE_TTL_MS,phone)
    teamAudit(db,actor.userId,actor.companyId,'team.invited',{email,role})
    return { invitation: { token, email, role, expiresAt: now+INVITE_TTL_MS } }
  })
}

// Only call inside the createCompany BEGIN IMMEDIATE transaction.
export function createFirstOwnerInvitationTx(db, adminId, companyId, email, phone) {
  const token = randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(token).digest('hex')
  const now = Date.now()
  db.prepare(`INSERT INTO company_invitations
    (token_hash,company_id,email,tenant_role,invited_by,created_at,expires_at,owner_phone)
    VALUES(?,?,?,'owner',?,?,?,?)`)
    .run(hash,companyId,email,adminId,now,now+INVITE_TTL_MS,phone)
  teamAudit(db,adminId,companyId,'team.invited',{email,role:'owner'})
  return {token,email,role:'owner',expiresAt:now+INVITE_TTL_MS}
}

export function invitationDetails(db, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const hash = createHash('sha256').update(token).digest('hex')
  const row = db.prepare(`
    SELECT i.email,i.tenant_role,i.expires_at,i.owner_phone,c.name
    FROM company_invitations i JOIN companies c ON c.id=i.company_id
    WHERE i.token_hash=? AND i.consumed_at IS NULL AND i.revoked_at IS NULL
      AND i.expires_at > ? AND c.status='active'
  `).get(hash,Date.now())
  return row ? { email:row.email, role:row.tenant_role, companyName:row.name, expiresAt:row.expires_at,
    requiresWhatsappVerification:Boolean(row.owner_phone) } : null
}

function ownerOtpHash(config, inviteHash, code) {
  return createHmac('sha256', config.encryptionKey)
    .update('owner-enrollment:v1:'+inviteHash+':'+code).digest('hex')
}

export function startOwnerEnrollment(db, config, token) {
  if (!whatsappEnabled(config)) return { error:'WHATSAPP_UNAVAILABLE' }
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { error:'INVITE_UNAVAILABLE' }
  const hash = createHash('sha256').update(token).digest('hex')
  return inTransaction(db, () => {
    const now = Date.now()
    const invite = db.prepare(`SELECT i.*,c.status FROM company_invitations i
      JOIN companies c ON c.id=i.company_id
      WHERE i.token_hash=? AND i.tenant_role='owner' AND i.owner_phone IS NOT NULL
        AND i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>?
        AND c.status='active'`).get(hash,now)
    if (!invite) return {error:'INVITE_UNAVAILABLE'}
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(invite.email))
      return {error:'INVITE_LOGIN_REQUIRED'}
    if (db.prepare('SELECT 1 FROM users WHERE whatsapp_phone=?').get(invite.owner_phone))
      return {error:'WHATSAPP_PHONE_IN_USE'}
    // Fixed quota and cooldown prevent anonymous message flooding.
    const currentWindow = invite.owner_otp_window_start && now-invite.owner_otp_window_start<OTP_WINDOW_MS
    const sentCount = currentWindow ? invite.owner_otp_sends : 0
    if (sentCount >= 5 || (invite.owner_otp_sent_at && now-invite.owner_otp_sent_at<60000))
      return {error:'TRY_LATER'}
    const code = String(randomInt(0,1000000)).padStart(6,'0')
    const otpHash = ownerOtpHash(config,hash,code)
    db.prepare(`UPDATE company_invitations
      SET owner_otp_hash=?,owner_otp_expires_at=?,owner_otp_attempts=0,
      owner_otp_sent_at=?,owner_otp_window_start=?,owner_otp_sends=?
      WHERE token_hash=?`)
      .run(otpHash,now+OTP_TTL_MS,now,currentWindow?invite.owner_otp_window_start:now,sentCount+1,hash)
    return {phone:invite.owner_phone,code,hash:otpHash}
  })
}

// Fail invalid owner challenges before running expensive password hashing.
// acceptInvitation repeats verification inside its final transaction to close races.
export function preflightOwnerEnrollment(db, config, token, code) {
  if (config.mode !== 'production' || !whatsappEnabled(config) ||
      typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return {error:'INVALID_OWNER_OTP'}
  }
  const hash = createHash('sha256').update(token).digest('hex')
  return inTransaction(db, () => {
    const now = Date.now()
    const invite = db.prepare(`
      SELECT i.owner_otp_hash,i.owner_otp_expires_at,i.owner_otp_attempts
      FROM company_invitations i JOIN companies c ON c.id=i.company_id
      WHERE i.token_hash=? AND i.tenant_role='owner' AND i.owner_phone IS NOT NULL
        AND i.consumed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>?
        AND c.status='active'
    `).get(hash,now)
    if (!invite || !invite.owner_otp_hash || !invite.owner_otp_expires_at ||
        invite.owner_otp_expires_at<=now || invite.owner_otp_attempts>=5) {
      return {error:'INVALID_OWNER_OTP'}
    }
    const provided = ownerOtpHash(config,hash,code)
    if (!timingSafeEqual(Buffer.from(provided,'hex'),Buffer.from(invite.owner_otp_hash,'hex'))) {
      db.prepare('UPDATE company_invitations SET owner_otp_attempts=owner_otp_attempts+1 WHERE token_hash=?')
        .run(hash)
      return {error:'INVALID_OWNER_OTP'}
    }
    return {valid:true}
  })
}

export function invalidateOwnerEnrollment(db, token, otpHash) {
  if (typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return
  const hash = createHash('sha256').update(token).digest('hex')
  db.prepare('UPDATE company_invitations SET owner_otp_hash=NULL,owner_otp_expires_at=NULL WHERE token_hash=? AND owner_otp_hash=?')
    .run(hash,otpHash)
}

class InviteConsumptionConflict extends Error {}

export function acceptInvitation(db, token, user, newPasswordHash, options = {}) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { error: 'INVITE_UNAVAILABLE' }
  const hash = createHash('sha256').update(token).digest('hex')
  try {
    return inTransaction(db, () => {
    if (user?.sessionToken !== undefined && !sessionIsActive(db,user.sessionToken,user.id)) return {error:'UNAUTHENTICATED'}
    const now = Date.now()
    const invite = db.prepare(`
      SELECT i.*,c.status
      FROM company_invitations i JOIN companies c ON c.id=i.company_id
      WHERE i.token_hash=? AND i.consumed_at IS NULL AND i.revoked_at IS NULL
        AND i.expires_at > ? AND c.status='active'
    `).get(hash,now)
    if (!invite) return { error:'INVITE_UNAVAILABLE' }
    // A bearer invitation cannot outlive the issuer's authority.
    const inviter = db.prepare(`
      SELECT u.role,u.platform_role,u.active,u.mfa_secret_cipher,
        m.permission,m.tenant_role
      FROM users u
      LEFT JOIN company_memberships m ON m.company_id=? AND m.user_id=u.id
      WHERE u.id=?
    `).get(invite.company_id,invite.invited_by)
    const issuerRole = inviter?.role === 'superadmin' &&
      ['owner','admin'].includes(inviter.platform_role) &&
      (options.config?.mode !== 'production' || inviter.mfa_secret_cipher)
      ? 'superadmin'
      : inviter?.role === 'user' && inviter.permission
        ? effectiveRole(inviter) : null
    if (!inviter || inviter.active !== 1 || !canAssign(issuerRole,invite.tenant_role))
      return { error:'INVITE_UNAVAILABLE' }
    // Prevent creating an orphan account when the final licensed seat is gone.
    if (companyUserLimitReached(db, invite.company_id)) return { error:'LICENSE_USER_LIMIT' }
    let account = user ? db.prepare('SELECT id,email,active FROM users WHERE id=? AND active=1').get(user.id) : null
    if (user && !account) return { error:'UNAUTHENTICATED' }
    if (account && account.email.toLowerCase() !== invite.email.toLowerCase()) return { error:'INVITE_EMAIL_MISMATCH' }
    if (!account) {
      if (db.prepare('SELECT 1 FROM users WHERE email=?').get(invite.email)) return { error:'INVITE_LOGIN_REQUIRED' }
      if (!newPasswordHash) return { error:'INVITE_PASSWORD_REQUIRED' }
      if (options.config?.mode === 'production') {
        if (invite.tenant_role !== 'owner' || !invite.owner_phone || !whatsappEnabled(options.config))
          return {error:'INVITE_IDENTITY_VERIFICATION_REQUIRED'}
        const code = options.code
        if (!invite.owner_otp_hash || !invite.owner_otp_expires_at || invite.owner_otp_expires_at<=now ||
          invite.owner_otp_attempts>=5 || typeof code!=='string' || !/^\d{6}$/.test(code))
          return {error:'INVALID_OWNER_OTP'}
        const provided = ownerOtpHash(options.config,hash,code)
        if (!timingSafeEqual(Buffer.from(provided,'hex'),Buffer.from(invite.owner_otp_hash,'hex'))) {
          db.prepare('UPDATE company_invitations SET owner_otp_attempts=owner_otp_attempts+1 WHERE token_hash=?').run(hash)
          return {error:'INVALID_OWNER_OTP'}
        }
        if (db.prepare('SELECT 1 FROM users WHERE whatsapp_phone=?').get(invite.owner_phone))
          return {error:'WHATSAPP_PHONE_IN_USE'}
      }
      const id = randomUUID()
      db.prepare(`
        INSERT INTO users(id,email,password_hash,role,created_at,password_changed_at,whatsapp_phone)
        VALUES(?,?,?,'user',?,?,?)`).run(id,invite.email,newPasswordHash,now,now,
          options.config?.mode==='production' ? invite.owner_phone : null)
      account = { id, email:invite.email, active:1 }
    }
    if (memberRow(db,invite.company_id,account.id)) return { error:'ALREADY_MEMBER' }
    const updated = db.prepare(`
      UPDATE company_invitations SET consumed_at=?,accepted_by=?
      WHERE token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?
    `).run(now,account.id,hash,Date.now())
    if (updated.changes !== 1) throw new InviteConsumptionConflict()
    db.prepare(`INSERT INTO company_memberships
      (company_id,user_id,permission,tenant_role,created_at)
      VALUES(?,?,?,?,?)`).run(invite.company_id,account.id,
        invite.tenant_role === 'owner' ? 'owner':'member',invite.tenant_role,now)
    teamAudit(db,account.id,invite.company_id,'team.joined',
      {userId:account.id,role:invite.tenant_role})
    return { companyId:invite.company_id, role:invite.tenant_role,
      email:account.email, registered:!user }
    })
  } catch (error) {
    if (error instanceof InviteConsumptionConflict) return { error:'INVITE_UNAVAILABLE' }
    throw error
  }
}

export function changeMember(db, actor, userId, role) {
  if (!validCompanyId(userId)) return { error:'MEMBER_NOT_FOUND' }
  if (role !== null && !TEAM_ROLES.includes(role)) return { error:'INVALID_TEAM_ROLE' }
  return inTransaction(db, () => {
    if (actor.sessionToken !== undefined && !sessionIsActive(db, actor.sessionToken, actor.userId)) return { error: 'UNAUTHENTICATED' }
    const fresh = teamActor(db,{id:actor.userId,role:actor.role},actor.companyId,actor.role==='superadmin')
    if (!fresh || fresh.role!==actor.role ||
        (actor.role==='superadmin' && !platformWriteAllowed(db,actor.userId,actor.requireMfa))) return {error:'TEAM_FORBIDDEN'}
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
    // Never resurrect old bearer links if the member is later reappointed.
    const stale=db.prepare(`UPDATE company_invitations SET revoked_at=?
      WHERE company_id=? AND invited_by=? AND consumed_at IS NULL AND revoked_at IS NULL`)
      .run(Date.now(),actor.companyId,userId).changes
    if(stale) teamAudit(db,actor.userId,actor.companyId,'team.inviter_access_changed',
      {userId,revokedInvitations:stale})
    teamAudit(db,actor.userId,actor.companyId,role===null?'team.removed':'team.role_changed',
      {userId,previousRole:oldRole,...(role===null?{}:{role})})
    return { changed:true }
  })
}

export function cancelInvitation(db, actor, invitationId) {
  if (typeof invitationId!=='string' || !/^[a-f0-9]{64}$/i.test(invitationId)) return {error:'INVITE_UNAVAILABLE'}
  return inTransaction(db, () => {
    if (actor.sessionToken !== undefined && !sessionIsActive(db, actor.sessionToken, actor.userId)) return { error: 'UNAUTHENTICATED' }
    const fresh = teamActor(db,{id:actor.userId,role:actor.role},actor.companyId,actor.role==='superadmin')
    if (!fresh || fresh.role!==actor.role ||
        (actor.role==='superadmin' && !platformWriteAllowed(db,actor.userId,actor.requireMfa))) return {error:'TEAM_FORBIDDEN'}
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
