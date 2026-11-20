import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { normalizeEmail, revokeAllSessions, nextAdminAuditStamp, sessionIsActive } from './store.mjs'
import { invalidateOwnerPlatformInvitations, invalidateRecipientPlatformInvitations } from './platform-invitations.mjs'
import { notifyPlatformAudit } from './notifications.mjs'

export const PLATFORM_ROLES = Object.freeze(['owner', 'admin', 'viewer'])
const VALID_ROLES = new Set(PLATFORM_ROLES)

function authorizedOwner(db, actorId, config = null) {
  const actor = db.prepare('SELECT role, platform_role, active, mfa_secret_cipher FROM users WHERE id=?').get(actorId)
  return actor?.active === 1 && actor.role === 'superadmin' && actor.platform_role === 'owner' &&
    (config?.mode !== 'production' || actor.mfa_secret_cipher !== null)
}

function event(db, actorId, targetId, action, details) {
  const id = randomUUID(), stamp = nextAdminAuditStamp(db)
  db.prepare(`INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at)
    VALUES(?,?,'platform_user',?,?,?,?)`)
    .run(id, actorId, targetId, action, JSON.stringify(details), stamp)
  notifyPlatformAudit(db, id, action, stamp)
}

function ownerCount(db) {
  return db.prepare("SELECT COUNT(*) AS total FROM users WHERE role='superadmin' AND platform_role='owner' AND active=1").get().total
}

export function listPlatformAdmins(db, params = new URLSearchParams()) {
  const rawPage = params.get('page') ?? '1'
  const rawLimit = params.get('limit') ?? '20'
  const search = (params.get('search') ?? '').trim().toLowerCase()
  if (!/^[1-9]\d{0,6}$/.test(rawPage) || !/^(10|20|50)$/.test(rawLimit) || search.length > 80)
    return { error: 'INVALID_FILTERS' }
  const pageNumber = Number(rawPage), limit = Number(rawLimit)
  const where = "role='superadmin' AND (?='' OR instr(lower(email),?)>0)"
  const total = db.prepare('SELECT COUNT(*) AS n FROM users WHERE '+where).get(search,search).n
  const pages = Math.max(1,Math.ceil(total/limit)), page = Math.min(pageNumber,pages)
  const members = db.prepare(`SELECT id AS userId,email,platform_role AS role,active,created_at AS createdAt,
    (mfa_secret_cipher IS NOT NULL) AS mfaEnabled FROM users WHERE ${where}
    ORDER BY CASE platform_role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
      active DESC, lower(email) ASC LIMIT ? OFFSET ?`)
    .all(search,search,limit,(page-1)*limit)
    .map(row => ({...row,active:Boolean(row.active),mfaEnabled:Boolean(row.mfaEnabled)}))
  const counts=db.prepare(`SELECT
    COUNT(*) AS total,
    COALESCE(SUM(CASE WHEN platform_role='owner' AND active=1 THEN 1 ELSE 0 END),0) AS owners,
    COALESCE(SUM(CASE WHEN platform_role='admin' AND active=1 THEN 1 ELSE 0 END),0) AS admins,
    COALESCE(SUM(CASE WHEN platform_role='viewer' AND active=1 THEN 1 ELSE 0 END),0) AS viewers
    FROM users WHERE role='superadmin'`).get()
  const activity=db.prepare(`SELECT a.id,a.event,a.created_at AS createdAt,u.email AS actorEmail,
    COALESCE(t.email,i.email) AS targetEmail,a.details_json AS detailsJson
    FROM admin_audit a JOIN users u ON u.id=a.actor_id
    LEFT JOIN users t ON t.id=a.entity_id AND a.entity_type='platform_user'
    LEFT JOIN platform_admin_invitations i ON i.token_hash=a.entity_id AND a.entity_type='platform_invitation'
    WHERE a.entity_type IN ('platform_user','platform_invitation')
    ORDER BY a.created_at DESC,a.id DESC LIMIT 15`).all().map(row => {
      // Invitation metadata is intentionally purged after 30 days. The immutable
      // audit event keeps its recipient address, so forensics remain attributable.
      const details=JSON.parse(row.detailsJson ?? '{}')
      return {
        id:row.id,event:row.event,createdAt:row.createdAt,
        actorEmail:row.actorEmail,
        targetEmail:row.targetEmail ?? (typeof details.email === 'string' ? details.email : 'Conta excluída'),
        details,
      }
    })
  return {members,total,page,pages,limit,summary:counts,activity}
}

export function grantPlatformAdmin(db, actorId, email, role, config = null, sessionToken = undefined) {
  const normalized = normalizeEmail(email)
  if (!normalized || !VALID_ROLES.has(role)) return {error:'INVALID_INPUT'}
  return inTransaction(db, () => {
    if (sessionToken !== undefined && !sessionIsActive(db,sessionToken,actorId)) return {error:'UNAUTHENTICATED'}
    if (!authorizedOwner(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
    const target=db.prepare('SELECT id,role,active FROM users WHERE email=?').get(normalized)
    if (!target || target.active!==1) return {error:'ACCOUNT_NOT_FOUND'}
    if (target.role==='superadmin') return {error:'ALREADY_ADMIN'}
    db.prepare("UPDATE users SET role='superadmin', platform_role=? WHERE id=? AND role='user' AND active=1")
      .run(role,target.id)
    invalidateRecipientPlatformInvitations(db,normalized,actorId,'direct_access_granted')
    revokeAllSessions(db,target.id)
    event(db,actorId,target.id,'platform.admin_granted',{role})
    return {changed:true}
  })
}

export function setPlatformAdminRole(db, actorId, targetId, role, config = null, sessionToken = undefined) {
  if (!VALID_ROLES.has(role)) return {error:'INVALID_INPUT'}
  return inTransaction(db, () => {
    if (sessionToken !== undefined && !sessionIsActive(db,sessionToken,actorId)) return {error:'UNAUTHENTICATED'}
    if (!authorizedOwner(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
    if (actorId===targetId) return {error:'SELF_CHANGE_FORBIDDEN'}
    const target=db.prepare('SELECT id,email,role,platform_role,active FROM users WHERE id=?').get(targetId)
    if (!target || target.role!=='superadmin') return {error:'ADMIN_NOT_FOUND'}
    if (target.platform_role===role) return {changed:false}
    if (target.platform_role==='owner' && target.active===1 && ownerCount(db)<=1)
      return {error:'LAST_PLATFORM_OWNER'}
    db.prepare('UPDATE users SET platform_role=? WHERE id=?').run(role,target.id)
    if (target.platform_role === 'owner' && role !== 'owner')
      invalidateOwnerPlatformInvitations(db,target.id,actorId,'owner_demoted')
    revokeAllSessions(db,target.id)
    event(db,actorId,target.id,'platform.admin_role_changed',{previousRole:target.platform_role,role})
    return {changed:true}
  })
}

export function revokePlatformAdmin(db, actorId, targetId, config = null, sessionToken = undefined) {
  return inTransaction(db, () => {
    if (sessionToken !== undefined && !sessionIsActive(db,sessionToken,actorId)) return {error:'UNAUTHENTICATED'}
    if (!authorizedOwner(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
    if (actorId===targetId) return {error:'SELF_CHANGE_FORBIDDEN'}
    const target=db.prepare('SELECT id,email,role,platform_role,active FROM users WHERE id=?').get(targetId)
    if (!target || target.role!=='superadmin') return {error:'ADMIN_NOT_FOUND'}
    if (target.platform_role==='owner' && target.active===1 && ownerCount(db)<=1)
      return {error:'LAST_PLATFORM_OWNER'}
    db.prepare("UPDATE users SET role='user', platform_role='viewer' WHERE id=?").run(target.id)
    invalidateOwnerPlatformInvitations(db,target.id,actorId,'platform_access_revoked')
    invalidateRecipientPlatformInvitations(db,target.email,actorId,'recipient_access_revoked')
    revokeAllSessions(db,target.id)
    event(db,actorId,target.id,'platform.admin_revoked',{previousRole:target.platform_role})
    return {changed:true}
  })
}
