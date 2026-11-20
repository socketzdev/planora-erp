import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { sessionIsActive, platformWriteAllowed, nextAdminAuditStamp } from './store.mjs'
import { notifyCompanyAudit } from './notifications.mjs'

// A route parameter is never an authorization grant. Only an active user explicitly
// assigned to an active company may enter that tenant. Superadmins have NO bypass.
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

export function validCompanyId(id) {
  return typeof id === 'string' && UUID_PATTERN.test(id)
}

export function tenantContext(db, user, companyId) {
  if (!validCompanyId(companyId)) return null
  const row = db.prepare(`
    SELECT c.id AS company_id, c.name, c.setup_status, m.permission,
      CASE WHEN m.permission='owner' THEN 'owner' ELSE m.tenant_role END AS role
    FROM company_memberships AS m
    JOIN companies AS c ON c.id = m.company_id
    JOIN users AS u ON u.id = m.user_id
    WHERE m.company_id = ? AND m.user_id = ?
      AND c.status = 'active' AND u.active = 1
    LIMIT 1
  `).get(companyId, user.id)
  return row ? {
    companyId: row.company_id,
    name: row.name,
    permission: row.permission,
    role: row.role,
    setupStatus: row.setup_status,
  } : null
}

export function listAccessibleCompanies(db, user) {
  return db.prepare(`
    SELECT c.id, c.name, c.setup_status, m.permission,
      CASE WHEN m.permission='owner' THEN 'owner' ELSE m.tenant_role END AS role
    FROM company_memberships AS m
    JOIN companies AS c ON c.id = m.company_id
    JOIN users AS u ON u.id = m.user_id
    WHERE m.user_id = ? AND c.status = 'active' AND u.active = 1
    ORDER BY c.name COLLATE NOCASE, c.id
  `).all(user.id).map(row => ({
    id: row.id,
    name: row.name,
    setupStatus: row.setup_status,
    permission: row.permission,
    role: row.role,
  }))
}

export function readTenantSettings(db, tenant) {
  const row = db.prepare(`
    SELECT locale, currency, timezone
    FROM company_settings WHERE company_id = ?
  `).get(tenant.companyId)
  return row ? {
    companyId: tenant.companyId,
    locale: row.locale,
    currency: row.currency,
    timezone: row.timezone,
  } : null
}

export function updateTenantSettings(db, tenant, user, body) {
  // Owners and managers may edit non-billing company preferences.
  if (!['owner','manager'].includes(tenant.role)) return { error: 'TENANT_READ_ONLY' }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).length !== 1 || typeof body.timezone !== 'string' ||
    body.timezone.length > 64 || !/^[A-Za-z][A-Za-z0-9/_+\-]{0,63}$/.test(body.timezone)) {
    return { error: 'INVALID_TENANT_SETTINGS' }
  }
  try { new Intl.DateTimeFormat('en-US', { timeZone: body.timezone }) }
  catch { return { error: 'INVALID_TENANT_SETTINGS' } }

  return inTransaction(db, () => {
    if (user.sessionToken !== undefined && !sessionIsActive(db,user.sessionToken,user.id)) return { error:'UNAUTHENTICATED' }
    // Reassert company and user authorization inside the write statement,
    // not just in route middleware. Never use a client-provided company_id.
    const current = db.prepare(`
      SELECT s.timezone FROM company_settings AS s
      JOIN company_memberships AS m ON m.company_id = s.company_id
      JOIN companies AS c ON c.id = s.company_id
      JOIN users AS u ON u.id = m.user_id
      WHERE s.company_id = ? AND m.user_id = ?
        AND (m.permission='owner' OR m.tenant_role='manager') AND c.status = 'active' AND u.active = 1
    `).get(tenant.companyId, user.id)
    if (!current) return { error: 'TENANT_NOT_FOUND' }
    if (current.timezone !== body.timezone) {
      const result = db.prepare('UPDATE company_settings SET timezone = ? WHERE company_id = ?')
        .run(body.timezone, tenant.companyId)
      if (result.changes !== 1) return { error: 'TENANT_SETTINGS_NOT_FOUND' }
      db.prepare(`
        INSERT INTO tenant_audit(id,company_id,actor_id,event,details_json,created_at)
        VALUES(?,?,?,?,?,?)
      `).run(randomUUID(), tenant.companyId, user.id, 'tenant.settings_timezone_changed',
        JSON.stringify({ previousTimezone: current.timezone, timezone: body.timezone }), Date.now())
    }
    return { settings: readTenantSettings(db, tenant) }
  })
}

// Explicit administrative preference editor. Does not create membership or a
// tenant impersonation session; only changes the selected company's timezone.
export function updateAdminCompanyTimezone(db, user, companyId, body, config = null) {
  if (!validCompanyId(companyId)) return {error:'COMPANY_NOT_FOUND'}
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.timezone !== 'string' ||
      body.timezone.length > 64 || !/^[A-Za-z][A-Za-z0-9/_+\-]{0,63}$/.test(body.timezone))
    return {error:'INVALID_TENANT_SETTINGS'}
  try { new Intl.DateTimeFormat('en-US', {timeZone:body.timezone}) }
  catch { return {error:'INVALID_TENANT_SETTINGS'} }
  return inTransaction(db, () => {
    if (user?.sessionToken !== undefined && !sessionIsActive(db, user.sessionToken, user.id))
      return {error:'UNAUTHENTICATED'}
    if (!platformWriteAllowed(db, user?.id, config?.mode === 'production'))
      return {error:'ADMIN_READ_ONLY'}
    const row = db.prepare(
      "SELECT s.timezone FROM company_settings s JOIN companies c ON c.id=s.company_id " +
      "WHERE s.company_id=? AND c.status='active'"
    ).get(companyId)
    if (!row) return {error:'COMPANY_NOT_FOUND'}
    if (row.timezone === body.timezone)
      return {settings:{companyId,timezone:row.timezone},changed:false}
    db.prepare('UPDATE company_settings SET timezone=? WHERE company_id=?')
      .run(body.timezone,companyId)
    const now=Date.now()
    db.prepare('INSERT INTO tenant_audit(id,company_id,actor_id,event,details_json,created_at) VALUES(?,?,?,?,?,?)')
      .run(randomUUID(),companyId,user.id,'tenant.admin_timezone_changed',
        JSON.stringify({previousTimezone:row.timezone,timezone:body.timezone}),now)
    const auditId = randomUUID(),stamp = nextAdminAuditStamp(db,now)
    db.prepare("INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) " +
      "VALUES(?,?,'company',?,?,?,?)")
      .run(auditId,user.id,companyId,'admin.company_timezone_updated',
        JSON.stringify({previousTimezone:row.timezone,timezone:body.timezone}),stamp)
    notifyCompanyAudit(db, auditId, 'admin.company_timezone_updated', companyId, stamp)
    return {settings:{companyId,timezone:body.timezone},changed:true}
  })
}

// The Superadmin may inspect administrative tenant boundaries, never read
// customer operational data through this administrative endpoint.
export function adminTenantSummary(db, companyId) {
  if (!validCompanyId(companyId)) return null
  const row = db.prepare(`
    SELECT c.id, c.name, c.status, c.setup_status,
           s.locale, s.currency, s.timezone
    FROM companies AS c
    LEFT JOIN company_settings AS s ON s.company_id = c.id
    WHERE c.id = ?
  `).get(companyId)
  if (!row) return null
  const counts = db.prepare(`
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN m.permission = 'owner' THEN 1 ELSE 0 END), 0) AS owners,
      COALESCE(SUM(CASE WHEN u.active = 1 THEN 1 ELSE 0 END), 0) AS active_members
    FROM company_memberships AS m
    JOIN users AS u ON u.id = m.user_id
    WHERE m.company_id = ?
  `).get(companyId)
  return {
    companyId: row.id,
    name: row.name,
    status: row.status,
    setupStatus: row.setup_status,
    settings: { locale: row.locale, currency: row.currency, timezone: row.timezone },
    members: { total: counts.total, owners: counts.owners, active: counts.active_members },
  }
}
