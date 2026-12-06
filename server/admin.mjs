import { randomUUID, createHash } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { provisionWorkspaceTx, workspaceStatus } from './provisioning.mjs'
import { adminTenantSummary, validCompanyId } from './tenancy.mjs'
import { accessForCompany } from './subscriptions.mjs'
import { findAssignablePlan } from './billing-plans.mjs'
import { requireBillingOwner } from './billing-authorization.mjs'
import { audit, normalizeEmail, platformWriteAllowed, sessionIsActive } from './store.mjs'
import { normalizeWhatsappPhone } from './whatsapp.mjs'
import { createFirstOwnerInvitationTx } from './team.mjs'
import { notifyBillingEvent, notifyCompanyAudit } from './notifications.mjs'

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
const weekFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: 'short', timeZone: 'UTC',
})

function publicCompany(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? '',
    platform: row.platform,
    status: row.status,
    setupStatus: row.setup_status,
    createdAt: row.created_at,
  }
}

export function auditCompany(db, event, userId, companyId, details = null) {
  // Keep event ordering stable when two writes occur within the same millisecond.
  // Writes take place inside the caller's SQLite transaction.
  const last = db.prepare('SELECT MAX(created_at) AS stamp FROM admin_audit').get().stamp ?? 0
  const stamp = Math.max(Date.now(), last + 1)
  const id = randomUUID()
  db.prepare('INSERT INTO admin_audit (id, actor_id, entity_type, entity_id, event, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, userId, 'company', companyId, event, details ? JSON.stringify(details) : null, stamp)
  notifyCompanyAudit(db, id, event, companyId, stamp)
}

// The reporting period uses UTC throughout. Date labels in the UI use UTC too.
export function adminOverview(db, now = Date.now()) {
  const current = new Date(now)
  const startOfMonth = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1)
  const firstMonth = Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 11, 1)
  const afterLastMonth = Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1)
  const stats = db.prepare(
    "SELECT COUNT(*) AS total, " +
    "COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active, " +
    "COALESCE(SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN 1 ELSE 0 END), 0) AS new_month, " +
    "COALESCE(SUM(CASE WHEN platform = 'food' THEN 1 ELSE 0 END), 0) AS food_count, " +
    "COALESCE(SUM(CASE WHEN setup_status != 'ready' THEN 1 ELSE 0 END), 0) AS not_configured " +
    "FROM companies"
  ).get(startOfMonth, now)
  const previousCount = db.prepare('SELECT COUNT(*) AS total FROM companies WHERE created_at < ?').get(firstMonth).total
  const monthly = db.prepare(
    "SELECT strftime('%Y-%m', created_at / 1000, 'unixepoch') AS month, COUNT(*) AS total " +
    "FROM companies WHERE created_at >= ? AND created_at < ? GROUP BY month"
  ).all(firstMonth, afterLastMonth)
  const counts = new Map(monthly.map(row => [row.month, row.total]))
  let cumulative = previousCount
  const trend = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 11 + index, 1))
    const month = date.toISOString().slice(0, 7)
    const newCompanies = counts.get(month) ?? 0
    cumulative += newCompanies
    return {
      month,
      label: monthFormatter.format(date).replace('.', ''),
      total: cumulative,
      newCompanies,
    }
  })
  const dayOfWeek = current.getUTCDay()
  const todayUTC = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate())
  const mondayUTC = todayUTC - ((dayOfWeek + 6) % 7) * 86400000
  const firstWeek = mondayUTC - 6 * 7 * 86400000
  const weeklyRows = db.prepare(
    'SELECT CAST((created_at - ?) / 604800000 AS INTEGER) AS week_index, COUNT(*) AS total ' +
    'FROM companies WHERE created_at >= ? AND created_at <= ? GROUP BY week_index'
  ).all(firstWeek, firstWeek, now)
  const weeklyCounts = new Map(weeklyRows.map(row => [row.week_index, row.total]))
  const weeklyTrend = Array.from({ length: 7 }, (_, index) => ({
    label: weekFormatter.format(new Date(firstWeek + index * 604800000)),
    newCompanies: weeklyCounts.get(index) ?? 0,
  }))
  const recent = db.prepare(
    'SELECT id, name, phone, platform, status, setup_status, created_at FROM companies ORDER BY created_at DESC, id DESC LIMIT 5'
  ).all()
  const activity = db.prepare(
    "SELECT a.id, a.event, a.details_json, a.created_at, " +
    "COALESCE(c.name, 'Empresa excluída') AS company_name FROM admin_audit a " +
    "LEFT JOIN companies c ON c.id = a.entity_id AND a.entity_type = 'company' " +
    "WHERE a.entity_type = 'company' " +
    "ORDER BY a.created_at DESC, a.id DESC LIMIT 8"
  ).all().map(row => ({
    id: row.id, event: row.event, companyName: row.company_name,
    details: row.details_json ? JSON.parse(row.details_json) : null, createdAt: row.created_at,
  }))
  return {
    summary: {
      totalCompanies: stats.total,
      activeCompanies: stats.active,
      inactiveCompanies: stats.total - stats.active,
      newThisMonth: stats.new_month,
      notConfiguredCompanies: stats.not_configured,
    },
    trend,
    weeklyTrend,
    // Retained for backwards compatibility, not shown in Superadmin.
    platforms: [{ id: 'food', name: 'Planora Food', companies: stats.food_count }],
    companies: recent.map(publicCompany),
    activity,
  }
}

// Administrative company metadata only. Does not authorize tenant-private APIs or
// impersonate an owner. Every field is scoped to one validated company UUID.
export function getAdminCompanyDetails(db, companyId, now = Date.now()) {
  if (!validCompanyId(companyId)) return null
  const row = db.prepare(
    'SELECT c.id,c.name,c.slug,c.phone,c.platform,c.status,c.setup_status,c.created_at,' +
    'u.email AS created_by_email FROM companies c ' +
    'JOIN users u ON u.id=c.created_by WHERE c.id=?'
  ).get(companyId)
  if (!row) return null
  const summary = adminTenantSummary(db, companyId)
  const storedBrand = db.prepare('SELECT logo_data,banner_data,description,website FROM company_branding WHERE company_id=?').get(companyId)
  const branding = {
    logo: storedBrand?.logo_data ?? null,
    banner: storedBrand?.banner_data ?? null,
    description: storedBrand?.description ?? '',
    website: storedBrand?.website ?? '',
  }
  return {
    company: publicCompany(row),
    branding,
    slug: row.slug,
    createdByEmail: row.created_by_email,
    isolation: { ...summary, workspace: workspaceStatus(db, companyId) },
    subscription: accessForCompany(db, companyId, now),
  }
}

export function listCompanies(db, params) {
  const search = (params.get('search') ?? '').trim()
  const status = params.get('status') || 'all'
  const rawPage = params.get('page') || '1'
  const rawLimit = params.get('limit') || '20'
  if (search.length > 100 || /[\x00-\x1f\x7f]/.test(search) ||
      !['all', 'active', 'inactive'].includes(status) ||
      !/^[1-9]\d*$/.test(rawPage) || !/^[1-9]\d*$/.test(rawLimit)) {
    return { error: 'INVALID_FILTER' }
  }
  const page = Number(rawPage), limit = Number(rawLimit)
  if (!Number.isSafeInteger(page) || page > 1000000 || !Number.isSafeInteger(limit) || limit > 100) {
    return { error: 'INVALID_FILTER' }
  }
  const filters = []
  const args = []
  if (status !== 'all') {
    filters.push('status = ?')
    args.push(status)
  }
  if (search) {
    filters.push("name LIKE ? ESCAPE '\\' COLLATE NOCASE")
    args.push('%' + search.replace(/[\\%_]/g, char => '\\' + char) + '%')
  }
  const where = filters.length ? ' WHERE ' + filters.join(' AND ') : ''
  const total = db.prepare('SELECT COUNT(*) AS total FROM companies' + where).get(...args).total
  const pages = Math.max(1, Math.ceil(total / limit))
  const effectivePage = Math.min(page, pages)
  const rows = db.prepare(
    'SELECT id, name, phone, platform, status, setup_status, created_at FROM companies' +
    where + ' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?'
  ).all(...args, limit, (effectivePage - 1) * limit)
  return { companies: rows.map(publicCompany), total, page: effectivePage, limit, pages }
}

// A repeated request key yields the same company, including after an uncertain network response.
// Reject placeholder punctuation and strings with no actual phone digits, both
// when creating and when editing a company. 15 is the E.164 digit ceiling.
function validCompanyPhone(phone) {
  const digits = phone.replace(/\D/g, '').length
  return phone.length <= 25 && /^\+?[\d()\s-]{8,25}$/.test(phone) &&
    digits >= 8 && digits <= 15
}

export function createCompany(db, user, body, config = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'INVALID_COMPANY' }
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length < 3 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) return { error: 'INVALID_COMPANY_NAME' }
  if (phone && !validCompanyPhone(phone)) return { error: 'INVALID_PHONE' }
  if (body.platform !== undefined && body.platform !== 'food') return { error: 'INVALID_PLATFORM' }
  // Product types not built yet must never be provisioned as operational products.
  const planCode = body.planCode ?? null
  if (planCode !== null && (typeof planCode !== 'string' || !/^[a-z][a-z0-9-]{2,23}$/.test(planCode)))
    return {error:'INVALID_PLAN'}
  const ownerRequested = body.ownerEmail !== undefined || body.ownerPhone !== undefined
  const ownerEmail = ownerRequested ? normalizeEmail(body.ownerEmail) : null
  const ownerPhone = ownerRequested ? normalizeWhatsappPhone(body.ownerPhone) : null
  if (ownerRequested && (!ownerEmail || !ownerPhone)) return {error:'INVALID_COMPANY_OWNER'}
  // The key is optional only for backwards-compatible clients; the new UI always supplies one.
  const key = body.idempotencyKey ?? null
  if (key !== null && (typeof key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))) {
    return { error: 'INVALID_IDEMPOTENCY_KEY' }
  }
  if (planCode && !key) return {error:'INVALID_IDEMPOTENCY_KEY'}
  const fingerprint = createHash('sha256').update(JSON.stringify([name, phone, 'food', ...(ownerRequested ? [ownerEmail,ownerPhone] : []), ...(planCode ? [planCode,'trial-14d'] : [])])).digest('hex')
  return inTransaction(db, () => {
    if (user?.sessionToken !== undefined && !sessionIsActive(db, user.sessionToken, user.id)) return { error: 'UNAUTHENTICATED' }
    if (!platformWriteAllowed(db, user?.id, config?.mode === 'production')) return { error: 'ADMIN_READ_ONLY' }
    // Only a platform owner can grant an initial 14-day license. Verify again
    // *inside* the same write transaction, not just in the React interface.
    if (planCode) {
      const denied = requireBillingOwner(db, user, config)
      if (denied) return {error:denied}
    }
    if (key) {
      const existing = db.prepare('SELECT * FROM companies WHERE request_key = ?').get(key)
      if (existing) {
        if (existing.request_fingerprint !== fingerprint || existing.created_by !== user.id) {
          return { error: 'IDEMPOTENCY_CONFLICT' }
        }
        // A retry after a lost HTTP response must show the existing trial
        // accurately, never issue another subscription or re-expose invite tokens.
        const currentTrial = planCode ? accessForCompany(db, existing.id) : null
        const initialTrial = currentTrial?.status === 'trialing' && currentTrial?.source === 'trial'
          ? { planCode: currentTrial.planCode, endsAt: currentTrial.endsAt, status: 'trialing' }
          : null
        return { company: publicCompany(existing), replayed: true,
          ...(initialTrial ? {initialTrial} : {}) }
      }
    }
    // Validate the live catalog before inserting a single company-related row.
    // This prevents archived/unknown plans and partially provisioned companies.
    const selectedPlan = planCode ? findAssignablePlan(db,planCode) : null
    if (planCode && !selectedPlan) return {error:'INVALID_PLAN'}
    const id = randomUUID()
    const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'empresa'
    const now = Date.now()
    db.prepare(
      'INSERT INTO companies (id, name, slug, phone, platform, status, setup_status, request_key, request_fingerprint, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, slug + '-' + id.slice(0, 8), phone || null, 'food', 'active', 'not_configured', key, key ? fingerprint : null, now, user.id)
    // Persist defaults and bootstrap an isolated, EMPTY workspace atomically.
    // No menus, customers, orders or operational abilities are fabricated.
    db.prepare('INSERT INTO company_settings(company_id, locale, currency, timezone, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, 'pt-BR', 'BRL', 'America/Sao_Paulo', now)
    audit(db, 'admin.company_created', user.id)
    auditCompany(db, 'admin.company_created', user.id, id, { status: 'active', setupStatus: 'not_configured' })
    const setup = provisionWorkspaceTx(db,user.id,id)
    if (setup.error) throw new Error('Company workspace bootstrap failed')
    const ownerInvitation = ownerRequested ? createFirstOwnerInvitationTx(db,user.id,id,ownerEmail,ownerPhone) : null
    // Assigning a plan starts a clearly labeled 14-day evaluation. No invoice,
    // gateway, paid subscription or fabricated Food operation is created.
    let initialTrial = null
    if (selectedPlan) {
      const endsAt = now + 14 * 86_400_000
      db.prepare('INSERT INTO billing_subscriptions(company_id,plan_code,plan_version_id,status,source,period_end,grace_until,created_at,updated_at,updated_by) VALUES(?,?,?,\'trialing\',\'trial\',?,NULL,?,?,?)')
        .run(id,planCode,selectedPlan.id,endsAt,now,now,user.id)
      const eventId = randomUUID()
      db.prepare('INSERT INTO billing_events(id,company_id,actor_id,event,details_json,created_at) VALUES(?,?,?,?,?,?)')
        .run(eventId,id,user.id,'subscription.trial_started',JSON.stringify({planCode,source:'trial',endsAt}),now)
      notifyBillingEvent(db,eventId,'subscription.trial_started',now)
      initialTrial = {planCode,endsAt,status:'trialing'}
    }
    return { company: publicCompany({ id, name, phone, platform: 'food', status: 'active', setup_status: 'ready', created_at: now }),
      replayed: false, ...(ownerInvitation ? {ownerInvitation} : {}), ...(initialTrial ? {initialTrial} : {}) }
  })
}

// Only raster bytes, never SVG/HTML or arbitrary external image URLs.
function validBrandImage(value, maxBytes) {
  if (value === null) return true // Explicitly remove a previous image.
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes * 4 / 3) + 80) return false
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) return false
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length < 16 || bytes.length > maxBytes || bytes.toString('base64') !== match[2]) return false
  if (match[1] === 'png') return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  if (match[1] === 'jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP'
}
function validBrandWebsite(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || /[\x00-\x1f\x7f]/.test(raw)) return null
  const value = raw.trim()
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null
    return url.href
  } catch { return null }
}

const COMPANY_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

// Strict, atomic updates; never allow the client to change tenant IDs, roles,
// provisioning state or immutable audit metadata through the company editor.
export function updateCompanyStatus(db, user, id, body, config = null) {
  if (!COMPANY_ID.test(id)) return { error: 'COMPANY_NOT_FOUND' }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'INVALID_INPUT' }
  const keys = Object.keys(body)
  if (!keys.length || keys.some(key => !['name', 'phone', 'status', 'logo', 'banner', 'description', 'website'].includes(key))) return { error: 'INVALID_INPUT' }
  let name
  let phone
  if (Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string') return { error: 'INVALID_COMPANY_NAME' }
    name = body.name.trim().replace(/\s+/g, ' ')
    if (name.length < 3 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) return { error: 'INVALID_COMPANY_NAME' }
  }
  if (Object.hasOwn(body, 'phone')) {
    if (typeof body.phone !== 'string') return { error: 'INVALID_PHONE' }
    phone = body.phone.trim()
    if (phone && !validCompanyPhone(phone)) return { error: 'INVALID_PHONE' }
  }
  if (Object.hasOwn(body, 'logo') && !validBrandImage(body.logo, 256_000)) return { error: 'INVALID_LOGO' }
  if (Object.hasOwn(body, 'banner') && !validBrandImage(body.banner, 768_000)) return { error: 'INVALID_BANNER' }
  if (Object.hasOwn(body, 'description') && (
    typeof body.description !== 'string' || body.description.length > 280 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.description) || /<\/?[a-z!]/i.test(body.description)
  )) return { error: 'INVALID_DESCRIPTION' }
  const website = Object.hasOwn(body, 'website') ? validBrandWebsite(body.website) : undefined
  if (website === null) return { error: 'INVALID_WEBSITE' }
  if (Object.hasOwn(body, 'status') && !['active', 'inactive'].includes(body.status)) {
    return { error: 'INVALID_STATUS' }
  }
  return inTransaction(db, () => {
    if (user?.sessionToken !== undefined && !sessionIsActive(db, user.sessionToken, user.id)) return { error: 'UNAUTHENTICATED' }
    if (!platformWriteAllowed(db, user?.id, config?.mode === 'production')) return { error: 'ADMIN_READ_ONLY' }
    const current = db.prepare('SELECT * FROM companies WHERE id = ?').get(id)
    if (!current) return { error: 'COMPANY_NOT_FOUND' }
    const nextName = name ?? current.name
    const nextPhone = phone === undefined ? current.phone : (phone || null)
    const nextStatus = body.status ?? current.status
    const changedFields = []
    if (nextName !== current.name) changedFields.push('name')
    if (nextPhone !== current.phone) changedFields.push('phone')
    if (nextStatus !== current.status) changedFields.push('status')
    // Status and contact edits must not load multi-megabyte images unnecessarily.
    const brandingRequested = ['logo','banner','description','website'].some(key => Object.hasOwn(body, key))
    const stored = brandingRequested
      ? db.prepare('SELECT * FROM company_branding WHERE company_id=?').get(id)
      : null
    const nextBrand = {
      logo: Object.hasOwn(body,'logo') ? body.logo : (stored?.logo_data ?? null),
      banner: Object.hasOwn(body,'banner') ? body.banner : (stored?.banner_data ?? null),
      description: Object.hasOwn(body,'description') ? body.description.trim() : (stored?.description ?? ''),
      website: website === undefined ? (stored?.website ?? '') : website,
    }
    if (brandingRequested) {
      if (nextBrand.logo !== (stored?.logo_data ?? null)) changedFields.push('logo')
      if (nextBrand.banner !== (stored?.banner_data ?? null)) changedFields.push('banner')
      if (nextBrand.description !== (stored?.description ?? '')) changedFields.push('description')
      if (nextBrand.website !== (stored?.website ?? '')) changedFields.push('website')
    }
    if (changedFields.length) {
      if (changedFields.some(field => ['name','phone','status'].includes(field))) {
        db.prepare('UPDATE companies SET name = ?, phone = ?, status = ? WHERE id = ?')
          .run(nextName, nextPhone, nextStatus, id)
      }
      if (changedFields.some(field => ['logo','banner','description','website'].includes(field))) {
        db.prepare(
          'INSERT INTO company_branding(company_id,logo_data,banner_data,description,website,updated_at) VALUES(?,?,?,?,?,?) ' +
          'ON CONFLICT(company_id) DO UPDATE SET logo_data=excluded.logo_data,banner_data=excluded.banner_data,' +
          'description=excluded.description,website=excluded.website,updated_at=excluded.updated_at'
        ).run(id, nextBrand.logo, nextBrand.banner, nextBrand.description, nextBrand.website, Date.now())
      }
      if (changedFields.some(field => field !== 'status')) {
        // Never log private image bytes or contact data.
        auditCompany(db, 'admin.company_updated', user.id, id, { fields: changedFields.filter(field => field !== 'status') })
      }
      if (changedFields.includes('status')) {
        auditCompany(db, 'admin.company_status_changed', user.id, id, {
          previousStatus: current.status, status: nextStatus,
        })
      }
    }
    return { company: publicCompany({ ...current, name: nextName, phone: nextPhone, status: nextStatus }), changed: Boolean(changedFields.length) }
  })
}

/** Permanent company deletion. Restricted to platform owners; never erase billing evidence.
 * The exact current name is checked under the same write lock as the deletion. */
export function deleteCompany(db, user, id, body, config = null) {
  if (!COMPANY_ID.test(id)) return { error: 'COMPANY_NOT_FOUND' }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.confirmName !== 'string') {
    return { error: 'INVALID_INPUT' }
  }
  return inTransaction(db, () => {
    const accessError = requireBillingOwner(db, user, config)
    if (accessError) return { error: accessError }
    const company = db.prepare('SELECT id,name,status FROM companies WHERE id=?').get(id)
    if (!company) return { error: 'COMPANY_NOT_FOUND' }
    if (company.name !== body.confirmName) return { error: 'COMPANY_NAME_MISMATCH' }
    if (company.status !== 'inactive') return { error: 'COMPANY_MUST_BE_INACTIVE' }
    // Financial and gateway-managed records may require statutory retention.
    // Do not cascade-delete any issued invoices or external payment contracts.
    if (db.prepare('SELECT 1 FROM billing_invoices WHERE company_id=? LIMIT 1').get(id) ||
        db.prepare("SELECT 1 FROM billing_subscriptions WHERE company_id=? AND source='gateway' LIMIT 1").get(id)) {
      return { error: 'COMPANY_HAS_BILLING_RECORDS' }
    }
    // A Food shift owns its manual payments and cash movements. Keep the entire ledger.
    if (db.prepare('SELECT 1 FROM food_cash_shifts WHERE company_id=? LIMIT 1').get(id)) {
      return { error: 'COMPANY_HAS_FOOD_CASH_RECORDS' }
    }
    // tenant_audit is NEVER deleted with the company (v25): company_id is
    // nullable with ON DELETE SET NULL and company_id_retained keeps the
    // original UUID, so the audit trail survives the deletion it records.
    // SQLite cascades clean memberships, branding and workspaces.
    db.prepare('DELETE FROM companies WHERE id=?').run(id)
    // Preserve a minimal actor/UUID audit, without name, phone or images.
    auditCompany(db, 'admin.company_deleted', user.id, id, { permanent: true })
    return { deleted: true, companyId: id }
  })
}

// Paginated, server-scoped history. Never accept arbitrary SQL/order/field names.
export function listCompanyActivity(db, id, params) {
  if (!COMPANY_ID.test(id) || !db.prepare('SELECT 1 FROM companies WHERE id = ?').get(id)) {
    return { error: 'COMPANY_NOT_FOUND' }
  }
  const rawPage = params.get('page') ?? '1'
  const rawLimit = params.get('limit') ?? '10'
  if (!/^[1-9]\d*$/.test(rawPage) || !/^[1-9]\d*$/.test(rawLimit)) return { error: 'INVALID_FILTER' }
  const page = Number(rawPage), limit = Number(rawLimit)
  if (!Number.isSafeInteger(page) || page > 100000 || !Number.isSafeInteger(limit) || limit > 50) {
    return { error: 'INVALID_FILTER' }
  }
  const total = db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE entity_type='company' AND entity_id=?").get(id).n
  const pages = Math.max(1, Math.ceil(total / limit))
  const effectivePage = Math.min(page, pages)
  const rows = db.prepare(
    "SELECT a.id,a.event,a.created_at,u.email AS actor_email FROM admin_audit a " +
    "JOIN users u ON u.id=a.actor_id WHERE a.entity_type='company' AND a.entity_id=? " +
    "ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?"
  ).all(id, limit, (effectivePage - 1) * limit)
  return { events: rows.map(row => ({
    id: row.id, event: row.event, createdAt: row.created_at, actorEmail: row.actor_email,
  })), total, page: effectivePage, pages, limit }
}

