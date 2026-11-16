import { randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { audit } from './store.mjs'

function publicCompany(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? '',
    platform: row.platform,
    status: row.status,
    createdAt: row.created_at,
  }
}

export function auditCompany(db, event, userId, companyId) {
  db.prepare('INSERT INTO admin_audit (id, actor_id, entity_type, entity_id, event, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, 'company', companyId, event, Date.now())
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
    "COALESCE(SUM(CASE WHEN platform = 'food' THEN 1 ELSE 0 END), 0) AS food_count " +
    "FROM companies"
  ).get(startOfMonth, now)
  const previousCount = db.prepare('SELECT COUNT(*) AS total FROM companies WHERE created_at < ?').get(firstMonth).total
  const monthly = db.prepare(
    "SELECT strftime('%Y-%m', created_at / 1000, 'unixepoch') AS month, COUNT(*) AS total " +
    "FROM companies WHERE created_at >= ? AND created_at < ? GROUP BY month"
  ).all(firstMonth, afterLastMonth)
  const counts = new Map(monthly.map(row => [row.month, row.total]))
  const formatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
  let cumulative = previousCount
  const trend = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 11 + index, 1))
    const month = date.toISOString().slice(0, 7)
    const newCompanies = counts.get(month) ?? 0
    cumulative += newCompanies
    return {
      month,
      label: formatter.format(date).replace('.', ''),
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
  const weeklyFormatter = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: 'short', timeZone: 'UTC',
  })
  const weeklyTrend = Array.from({ length: 7 }, (_, index) => ({
    label: weeklyFormatter.format(new Date(firstWeek + index * 604800000)),
    newCompanies: weeklyCounts.get(index) ?? 0,
  }))
  const recent = db.prepare(
    'SELECT id, name, phone, platform, status, created_at FROM companies ORDER BY created_at DESC, id DESC LIMIT 5'
  ).all()
  return {
    summary: {
      totalCompanies: stats.total,
      activeCompanies: stats.active,
      inactiveCompanies: stats.total - stats.active,
      newThisMonth: stats.new_month,
    },
    trend,
    weeklyTrend,
    // Retained for backwards compatibility, not shown in Superadmin.
    platforms: [{ id: 'food', name: 'Planora Food', companies: stats.food_count }],
    companies: recent.map(publicCompany),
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
    'SELECT id, name, phone, platform, status, created_at FROM companies' +
    where + ' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?'
  ).all(...args, limit, (effectivePage - 1) * limit)
  return { companies: rows.map(publicCompany), total, page: effectivePage, limit, pages }
}

export function createCompany(db, user, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'INVALID_COMPANY' }
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length < 3 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) return { error: 'INVALID_COMPANY_NAME' }
  if (phone && (phone.length > 25 || !/^[+\d()\s-]{8,25}$/.test(phone))) return { error: 'INVALID_PHONE' }
  if (body.platform !== undefined && body.platform !== 'food') return { error: 'INVALID_PLATFORM' }
  const id = randomUUID()
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'empresa'
  const now = Date.now()
  inTransaction(db, () => {
    db.prepare(
      'INSERT INTO companies (id, name, slug, phone, platform, status, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, slug + '-' + id.slice(0, 8), phone || null, 'food', 'active', now, user.id)
    audit(db, 'admin.company_created', user.id)
    auditCompany(db, 'admin.company_created', user.id, id)
  })
  return { company: { id, name, phone, platform: 'food', status: 'active', createdAt: now } }
}

export function updateCompanyStatus(db, user, id, body) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)) {
    return { error: 'COMPANY_NOT_FOUND' }
  }
  if (!body || typeof body !== 'object' || !['active', 'inactive'].includes(body.status)) {
    return { error: 'INVALID_STATUS' }
  }
  return inTransaction(db, () => {
    const current = db.prepare('SELECT * FROM companies WHERE id = ?').get(id)
    if (!current) return { error: 'COMPANY_NOT_FOUND' }
    if (current.status !== body.status) {
      db.prepare('UPDATE companies SET status = ? WHERE id = ?').run(body.status, id)
      auditCompany(db, 'admin.company_status_changed', user.id, id)
    }
    return { company: publicCompany({ ...current, status: body.status }) }
  })
}
