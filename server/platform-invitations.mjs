import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { normalizeEmail, revokeAllSessions, nextAdminAuditStamp, sessionIsActive } from './store.mjs'
import { normalizeWhatsappPhone, whatsappEnabled } from './whatsapp.mjs'
import { notifyPlatformAudit } from './notifications.mjs'

const INVITE_MS = 48 * 60 * 60 * 1000
const OTP_MS = 5 * 60 * 1000
const WINDOW_MS = 60 * 60 * 1000
const VALID_ROLES = new Set(['owner','admin','viewer'])
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/
const CODE_RE = /^\d{6}$/

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}
function otpHash(config, hash, code) {
  return createHmac('sha256', config.encryptionKey).update('platform-invite:v1:'+hash+':'+code).digest('hex')
}
function ownerAuthorized(db, actorId, config = null) {
  return Boolean(db.prepare(
    "SELECT 1 FROM users WHERE id=? AND role='superadmin' AND platform_role='owner' AND active=1 AND (?=0 OR mfa_secret_cipher IS NOT NULL)"
  ).get(actorId,config?.mode === 'production' ? 1 : 0))
}
function record(db, actorId, id, event, details) {
  const auditId = randomUUID(), stamp = nextAdminAuditStamp(db)
  db.prepare("INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) " +
    "VALUES(?,?,'platform_invitation',?,?,?,?)")
    .run(auditId,actorId,id,event,JSON.stringify(details),stamp)
  notifyPlatformAudit(db, auditId, event, stamp)
}
function validInvite(db, token, now = Date.now()) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null
  return db.prepare(
    "SELECT i.* FROM platform_admin_invitations i JOIN users inviter ON inviter.id=i.invited_by " +
    "WHERE i.token_hash=? AND i.revoked_at IS NULL AND i.consumed_at IS NULL " +
    "AND i.expires_at>? AND inviter.active=1 AND inviter.role='superadmin' " +
    "AND inviter.platform_role='owner'"
  ).get(tokenHash(token),now)
}
function existingAccount(db, email) {
  return db.prepare('SELECT id,email,active,role,mfa_secret_cipher FROM users WHERE email=?').get(email)
}
function limitTokenSends(db, config, phone, now) {
  const key=createHmac('sha256',config.encryptionKey).update('platform-invite-phone:'+phone).digest('hex')
  const row=db.prepare('SELECT count,window_start FROM whatsapp_limits WHERE bucket_hash=?').get(key)
  const count=row && row.window_start+WINDOW_MS>now ? row.count : 0
  if(count>=7) return false
  db.prepare('INSERT INTO whatsapp_limits(bucket_hash,count,window_start) VALUES(?,?,?) ' +
    'ON CONFLICT(bucket_hash) DO UPDATE SET count=excluded.count,window_start=excluded.window_start')
    .run(key,count+1,count ? row.window_start : now)
  return true
}
function state(row, now) {
  if (row.consumed_at!==null) return 'accepted'
  if (row.revoked_at!==null) return 'revoked'
  if (row.expires_at<=now) return 'expired'
  return 'pending'
}

export function listPlatformInvitations(db, actorId, params = new URLSearchParams(), config = null) {
  if(!ownerAuthorized(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
  const rawPage=params.get('page') ?? '1'
  const filter=params.get('status') ?? 'all'
  const search=(params.get('search') ?? '').trim().toLowerCase()
  if(!/^[1-9]\d{0,6}$/.test(rawPage) || !['all','pending','accepted','expired','revoked'].includes(filter) || search.length>80)
    return {error:'INVALID_FILTERS'}
  const now=Date.now()
  const statusExpr="CASE WHEN consumed_at IS NOT NULL THEN 'accepted' WHEN revoked_at IS NOT NULL " +
    "THEN 'revoked' WHEN expires_at <= ? THEN 'expired' ELSE 'pending' END"
  const base="FROM platform_admin_invitations WHERE (?='all' OR "+statusExpr+"=?) " +
    "AND (?='' OR instr(lower(email),?)>0)"
  const paramsList=[filter,now,filter,search,search]
  const total=db.prepare('SELECT COUNT(*) AS n '+base).get(...paramsList).n
  const page=Math.min(Number(rawPage),Math.max(1,Math.ceil(total/20)))
  const invitations=db.prepare('SELECT token_hash AS id,email,platform_role AS role,phone,created_at AS createdAt, '+
    'expires_at AS expiresAt,revoked_at AS revokedAt,consumed_at AS consumedAt, '+
    statusExpr+' AS status '+base+' ORDER BY created_at DESC,token_hash DESC LIMIT 20 OFFSET ?')
    .all(now,...paramsList, (page-1)*20)
    .map(row=>({ ...row,phone:row.phone ? '••••'+row.phone.slice(-4) : null }))
  const pending=db.prepare("SELECT COUNT(*) AS n FROM platform_admin_invitations " +
    "WHERE revoked_at IS NULL AND consumed_at IS NULL AND expires_at>?").get(now).n
  return {invitations,total,page,pages:Math.max(1,Math.ceil(total/20)),pending}
}

export function createPlatformInvitation(db, actorId, body, config, sessionToken = undefined) {
  const email=normalizeEmail(body?.email),role=body?.role
  const phone=body?.phone ? normalizeWhatsappPhone(body.phone) : null
  if(!email || !VALID_ROLES.has(role) || (body.phone && !phone)) return {error:'INVALID_INPUT'}
  return inTransaction(db,()=>{
    if(sessionToken !== undefined && !sessionIsActive(db,sessionToken,actorId)) return {error:'UNAUTHENTICATED'}
    if(!ownerAuthorized(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
    const account=existingAccount(db,email)
    if(account?.role==='superadmin') return {error:'ALREADY_ADMIN'}
    if(account && account.active!==1) return {error:'ACCOUNT_INACTIVE'}
    // A new account needs independent verification at the invited phone;
    // possession of the invite link alone can never create a Superadmin.
    if(!account && !phone) return {error:'PHONE_REQUIRED'}
    if(!account && !whatsappEnabled(config)) return {error:'WHATSAPP_UNAVAILABLE'}
    if(!account && db.prepare('SELECT 1 FROM users WHERE whatsapp_phone=?').get(phone))
      return {error:'WHATSAPP_PHONE_IN_USE'}
    const now=Date.now()
    const recent=db.prepare('SELECT COUNT(*) AS n FROM platform_admin_invitations WHERE invited_by=? AND created_at>?')
      .get(actorId,now-86400000).n
    if(recent>=25) return {error:'INVITE_LIMIT'}
    const token=randomBytes(32).toString('base64url')
    const hash=tokenHash(token)
    db.prepare("UPDATE platform_admin_invitations SET revoked_at=? " +
      "WHERE email=? AND consumed_at IS NULL AND revoked_at IS NULL").run(now,email)
    db.prepare("INSERT INTO platform_admin_invitations(token_hash,email,platform_role,phone,invited_by,created_at,expires_at) " +
      "VALUES(?,?,?,?,?,?,?)").run(hash,email,role,phone,actorId,now,now+INVITE_MS)
    record(db,actorId,hash,'platform.invitation_created',{email,role,verification:!account?'whatsapp':'account'})
    return {invitation:{token,email,role,expiresAt:now+INVITE_MS,requiresWhatsapp:!account}}
  })
}

export function revokePlatformInvitation(db, actorId, hash, config = null, sessionToken = undefined) {
  if(typeof hash!=='string' || !/^[a-f0-9]{64}$/i.test(hash)) return {error:'INVITE_UNAVAILABLE'}
  return inTransaction(db,()=>{
    if(sessionToken !== undefined && !sessionIsActive(db,sessionToken,actorId)) return {error:'UNAUTHENTICATED'}
    if(!ownerAuthorized(db,actorId,config)) return {error:'PLATFORM_TEAM_FORBIDDEN'}
    const item=db.prepare('SELECT * FROM platform_admin_invitations WHERE token_hash=?').get(hash)
    if(!item || item.revoked_at!==null || item.consumed_at!==null || item.expires_at<=Date.now())
      return {error:'INVITE_UNAVAILABLE'}
    db.prepare("UPDATE platform_admin_invitations SET revoked_at=?,otp_hash=NULL WHERE token_hash=?")
      .run(Date.now(),hash)
    record(db,actorId,hash,'platform.invitation_revoked',{email:item.email,role:item.platform_role})
    return {revoked:true}
  })
}

export function previewPlatformInvitation(db, token, config) {
  const item=validInvite(db,token)
  if(!item) return {error:'INVITE_UNAVAILABLE'}
  const account=existingAccount(db,item.email)
  if(account?.role==='superadmin' || account?.active===0) return {error:'INVITE_UNAVAILABLE'}
  return {invitation:{
    email:item.email,role:item.platform_role,expiresAt:item.expires_at,
    existingAccount:Boolean(account),
    requiresWhatsapp:!account,
    signupAllowed:!account && Boolean(item.phone) && whatsappEnabled(config),
    phoneHint:item.phone ? '••••'+item.phone.slice(-4):null,
  }}
}

export function startPlatformInviteOtp(db, config, token) {
  if(!whatsappEnabled(config)) return {error:'WHATSAPP_UNAVAILABLE'}
  return inTransaction(db,()=>{
    const now=Date.now(),item=validInvite(db,token,now)
    if(!item || !item.phone) return {error:'INVITE_UNAVAILABLE'}
    if(existingAccount(db,item.email)) return {error:'INVITE_LOGIN_REQUIRED'}
    if(db.prepare('SELECT 1 FROM users WHERE whatsapp_phone=?').get(item.phone))
      return {error:'WHATSAPP_PHONE_IN_USE'}
    const inWindow=item.otp_window_start && item.otp_window_start+WINDOW_MS>now
    const sends=inWindow ? item.otp_sends : 0
    if(sends>=5 || (item.otp_sent_at && now-item.otp_sent_at<60000)) return {error:'TRY_LATER'}
    if(!limitTokenSends(db,config,item.phone,now)) return {error:'TRY_LATER'}
    const code=String(randomInt(0,1000000)).padStart(6,'0')
    const digest=otpHash(config,item.token_hash,code)
    db.prepare('UPDATE platform_admin_invitations SET otp_hash=?,otp_expires_at=?,otp_attempts=0, ' +
      'otp_sent_at=?,otp_window_start=?,otp_sends=? WHERE token_hash=?')
      .run(digest,now+OTP_MS,now,inWindow?item.otp_window_start:now,sends+1,item.token_hash)
    return {phone:item.phone,code,digest}
  })
}

export function invalidatePlatformInviteOtp(db,token,digest) {
  if(typeof token!=='string' || !TOKEN_RE.test(token)) return
  db.prepare('UPDATE platform_admin_invitations SET otp_hash=NULL,otp_expires_at=NULL ' +
    'WHERE token_hash=? AND otp_hash=?').run(tokenHash(token),digest)
}
function checkOtp(db, config, item, code, increment) {
  if(!CODE_RE.test(code ?? '') || !item.otp_hash || !item.otp_expires_at ||
    item.otp_expires_at<=Date.now() || item.otp_attempts>=5) return false
  const expected=Buffer.from(item.otp_hash,'hex')
  const actual=Buffer.from(otpHash(config,item.token_hash,code),'hex')
  if(timingSafeEqual(expected,actual))return true
  if(increment) db.prepare('UPDATE platform_admin_invitations SET otp_attempts=otp_attempts+1 WHERE token_hash=?')
    .run(item.token_hash)
  return false
}
export function preflightPlatformInviteOtp(db,config,token,code) {
  return inTransaction(db,()=>{
    const item=validInvite(db,token)
    if(!item || !item.phone || existingAccount(db,item.email) || !checkOtp(db,config,item,code,true))
      return {error:'INVALID_INVITE_OTP'}
    return {valid:true}
  })
}

class InviteConsumptionConflict extends Error {}

/**
 * An acceptance may cross the 48h deadline after inserting a new account.
 * A soft error returned from inTransaction would COMMIT that Superadmin row.
 * Throw a private sentinel so SQLite rolls the entire transaction back.
 */
export function acceptPlatformInvitation(db,token,user,newPasswordHash,config,code=null) {
  try {
    return inTransaction(db,()=>{
    if(user?.sessionToken !== undefined && !sessionIsActive(db,user.sessionToken,user.id)) return {error:'UNAUTHENTICATED'}
    const item=validInvite(db,token)
    if(!item) return {error:'INVITE_UNAVAILABLE'}
    let account=existingAccount(db,item.email)
    if(account?.active===0 || account?.role==='superadmin') return {error:'INVITE_UNAVAILABLE'}
    if(account){
      if(!user || user.id!==account.id) return {error:'INVITE_LOGIN_REQUIRED'}
      const live=db.prepare('SELECT id,active,role,email FROM users WHERE id=?').get(user.id)
      if(!live || live.active!==1 || live.role!=='user' || live.email.toLowerCase()!==item.email.toLowerCase())
        return {error:'INVITE_LOGIN_REQUIRED'}
    }else{
      if(user) return {error:'INVITE_EMAIL_MISMATCH'}
      if(!newPasswordHash || !item.phone || !whatsappEnabled(config))
        return {error:'INVITE_IDENTITY_VERIFICATION_REQUIRED'}
      if(!checkOtp(db,config,item,code,true)) return {error:'INVALID_INVITE_OTP'}
      if(db.prepare('SELECT 1 FROM users WHERE whatsapp_phone=?').get(item.phone))
        return {error:'WHATSAPP_PHONE_IN_USE'}
      const id=randomUUID(),now=Date.now()
      db.prepare('INSERT INTO users(id,email,password_hash,role,platform_role,whatsapp_phone,created_at,password_changed_at) '+
        "VALUES(?,?,?,'superadmin',?,?,?,?)")
        .run(id,item.email,newPasswordHash,item.platform_role,item.phone,now,now)
      account={id,email:item.email}
    }
    const now=Date.now()
    const updated=db.prepare('UPDATE platform_admin_invitations SET consumed_at=?,accepted_by=?,otp_hash=NULL '+
      'WHERE token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>?')
      .run(now,account.id,item.token_hash,now)
    if(updated.changes!==1) throw new InviteConsumptionConflict()
    if(user){
      db.prepare("UPDATE users SET role='superadmin',platform_role=? WHERE id=? AND role='user' AND active=1")
        .run(item.platform_role,account.id)
    }
    revokeAllSessions(db,account.id)
    record(db,account.id,item.token_hash,'platform.invitation_accepted',
      {email:item.email,role:item.platform_role,registered:!user})
    return {userId:account.id,email:account.email,role:item.platform_role,registered:!user}
    })
  } catch (error) {
    if (error instanceof InviteConsumptionConflict) return {error:'INVITE_UNAVAILABLE'}
    throw error
  }
}

/**
 * Invalidate outstanding bearer links within the caller's write transaction.
 * The only accepted predicates are trusted, fixed columns (not user-provided).
 */
function invalidatePendingInvites(db, column, value, actorId, reason) {
  const predicate=column==='invited_by'?'invited_by=?':'email=?'
  const pending=db.prepare(
    'SELECT token_hash,email,platform_role FROM platform_admin_invitations ' +
    'WHERE '+predicate+' AND consumed_at IS NULL AND revoked_at IS NULL'
  ).all(value)
  const now=Date.now()
  let revoked=0
  const update=db.prepare(
    'UPDATE platform_admin_invitations SET revoked_at=?,otp_hash=NULL,otp_expires_at=NULL ' +
    'WHERE token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL'
  )
  for(const item of pending){
    if(update.run(now,item.token_hash).changes===1){
      revoked++
      if(actorId)record(db,actorId,item.token_hash,'platform.invitation_revoked',
        {email:item.email,role:item.platform_role,reason})
    }
  }
  return revoked
}

/** Revoke outstanding invitations from an owner whose authority was removed. */
export function invalidateOwnerPlatformInvitations(db, inviterId, actorId = null, reason = 'owner_permission_removed') {
  return invalidatePendingInvites(db,'invited_by',inviterId,actorId,reason)
}

/** Prevent old invitations to a user from resurrecting after direct grants/revokes. */
export function invalidateRecipientPlatformInvitations(db, email, actorId = null, reason = 'recipient_access_changed') {
  const normalized=normalizeEmail(email)
  return normalized ? invalidatePendingInvites(db,'email',normalized,actorId,reason) : 0
}
