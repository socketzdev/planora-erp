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

export function adminOverview(db, now = Date.now()) {
  const rows = db.prepare(
    'SELECT id, name, phone, platform, status, created_at FROM companies ORDER BY created_at DESC, id DESC'
  ).all()
  const activeCompanies = rows.filter(row => row.status === 'active').length
  const thisMonth = new Date(now)
  const monthStart = Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth(), 1)
  const newThisMonth = rows.filter(row => row.created_at >= monthStart && row.created_at <= now).length
  const formatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
  const trend = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() - 11 + index, 1))
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
    return {
      month: date.toISOString().slice(0, 7),
      label: formatter.format(date).replace('.', ''),
      total: rows.filter(row => row.created_at < next.getTime()).length,
      newCompanies: rows.filter(row => row.created_at >= date.getTime() && row.created_at < next.getTime()).length,
    }
  })
  return {
    summary: {
      totalCompanies: rows.length,
      activeCompanies,
      inactiveCompanies: rows.length - activeCompanies,
      newThisMonth,
    },
    trend,
    platforms: [{ id: 'food', name: 'Planora Food', companies: rows.filter(row => row.platform === 'food').length }],
    companies: rows.slice(0, 100).map(publicCompany),
  }
}

export function createCompany(db, user, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'INVALID_COMPANY' }
  }
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  if (name.length < 3 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) {
    return { error: 'INVALID_COMPANY_NAME' }
  }
  if (phone && (phone.length > 25 || !/^[+\d()\s-]{8,25}$/.test(phone))) {
    return { error: 'INVALID_PHONE' }
  }
  if (body.platform !== undefined && body.platform !== 'food') {
    return { error: 'INVALID_PLATFORM' }
  }
  const id = randomUUID()
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'empresa'
  const now = Date.now()
  inTransaction(db, () => {
    db.prepare(
      'INSERT INTO companies (id, name, slug, phone, platform, status, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, slug + '-' + id.slice(0, 8), phone || null, 'food', 'active', now, user.id)
    audit(db, 'admin.company_created', user.id)
  })
  return { company: { id, name, phone, platform: 'food', status: 'active', createdAt: now } }
}
