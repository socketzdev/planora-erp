import { randomUUID } from 'node:crypto'

// Only authenticated Superadmins may consume this inbox. The recipient is
// ALWAYS obtained from the session by the HTTP layer, never from request JSON.
const CATEGORIES = new Set(['companies', 'team', 'billing', 'security'])
const FILTERS = new Set(['all', 'unread', 'archived'])
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const DEFAULT_PREFS = Object.freeze({ companies: true, team: true, billing: true, security: true })
const RETENTION_MS = 180 * 86_400_000

export function notificationPreferences(db, userId) {
  const row = db.prepare('SELECT * FROM platform_notification_preferences WHERE user_id=?').get(userId)
  return row ? {
    companies: Boolean(row.companies_enabled),
    team: Boolean(row.team_enabled),
    billing: Boolean(row.billing_enabled),
    security: true, // Mandatory security notifications cannot be muted.
  } : { ...DEFAULT_PREFS }
}

export function updateNotificationPreferences(db, userId, body, now = Date.now()) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).sort().join(',') !== 'billing,companies,team' ||
    !['billing', 'companies', 'team'].every(key => typeof body[key] === 'boolean')) {
    return { error: 'INVALID_PREFERENCES' }
  }
  db.prepare(
    'INSERT INTO platform_notification_preferences (user_id,companies_enabled,team_enabled,billing_enabled,updated_at) ' +
    'VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET ' +
    'companies_enabled=excluded.companies_enabled,team_enabled=excluded.team_enabled,' +
    'billing_enabled=excluded.billing_enabled,updated_at=excluded.updated_at'
  ).run(userId, Number(body.companies), Number(body.team), Number(body.billing), now)
  return { preferences: notificationPreferences(db, userId) }
}

function validateNotification(eventKey, category, title, body, href) {
  if (!CATEGORIES.has(category) || typeof eventKey !== 'string' || !eventKey ||
      typeof title !== 'string' || typeof body !== 'string' ||
      title.length > 120 || body.length > 300 ||
      (href !== null && (typeof href !== 'string' || !/^\/superadmin(?:\/|$)/.test(href)))) {
    throw new Error('Invalid internal notification')
  }
}

function publish(db, recipientId, eventKey, category, title, body, href = null, now = Date.now()) {
  validateNotification(eventKey, category, title, body, href)
  const active = db.prepare("SELECT id FROM users WHERE id=? AND role='superadmin' AND active=1").get(recipientId)
  if (!active) return false
  if (category !== 'security' && !notificationPreferences(db, recipientId)[category]) return false
  return db.prepare(
    'INSERT OR IGNORE INTO platform_notifications ' +
    '(id,recipient_id,event_key,category,title,body,href,created_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(randomUUID(), recipientId, eventKey, category, title, body, href, now).changes === 1
}

function publishToPlatform(db, eventKey, category, title, body, href, ownersOnly = false, now = Date.now()) {
  validateNotification(eventKey, category, title, body, href)
  const admins = db.prepare(
    'SELECT u.id,p.companies_enabled,p.team_enabled,p.billing_enabled FROM users u ' +
    'LEFT JOIN platform_notification_preferences p ON p.user_id=u.id ' +
    "WHERE u.role='superadmin' AND u.active=1" +
    (ownersOnly ? " AND u.platform_role='owner'" : '')
  ).all()
  const insert = db.prepare(
    'INSERT OR IGNORE INTO platform_notifications ' +
    '(id,recipient_id,event_key,category,title,body,href,created_at) VALUES (?,?,?,?,?,?,?,?)'
  )
  for (const user of admins) {
    if (category !== 'security' && user[category + '_enabled'] === 0) continue
    insert.run(randomUUID(), user.id, eventKey, category, title, body, href, now)
  }
}

const COMPANY_EVENTS = Object.freeze({
  'admin.company_created': ['Empresa cadastrada', 'Uma empresa foi cadastrada na plataforma.'],
  'admin.company_updated': ['Cadastro atualizado', 'Os dados de uma empresa foram atualizados.'],
  'admin.company_status_changed': ['Situação da empresa alterada', 'Uma empresa teve sua situação cadastral alterada.'],
  'admin.company_timezone_updated': ['Fuso horário atualizado', 'O fuso horário de uma empresa foi atualizado.'],
  'admin.company_workspace_provisioned': ['Ambiente preparado', 'Um ambiente técnico de empresa foi provisionado.'],
})

export function notifyCompanyAudit(db, auditId, event, companyId, now = Date.now()) {
  const message = COMPANY_EVENTS[event]
  if (!message) return
  // The route contains only a database-generated UUID, never a user-supplied URL.
  const href = UUID.test(companyId) ? '/superadmin/companies/' + companyId : '/superadmin/companies'
  publishToPlatform(db, 'company:' + auditId, 'companies', message[0], message[1], href, false, now)
}

const TEAM_EVENTS = Object.freeze({
  'platform.admin_granted': ['Administrador adicionado', 'Uma conta recebeu acesso à administração da plataforma.'],
  'platform.admin_role_changed': ['Cargo administrativo alterado', 'As permissões de uma conta administrativa foram atualizadas.'],
  'platform.admin_revoked': ['Acesso administrativo revogado', 'O acesso de uma conta administrativa foi removido.'],
  'platform.invitation_created': ['Convite administrativo criado', 'Um novo convite de acesso à plataforma foi emitido.'],
  'platform.invitation_accepted': ['Convite administrativo aceito', 'Uma pessoa aceitou um convite administrativo.'],
  'platform.invitation_revoked': ['Convite administrativo revogado', 'Um convite administrativo foi cancelado.'],
})

export function notifyPlatformAudit(db, auditId, event, now = Date.now()) {
  const message = TEAM_EVENTS[event]
  if (!message) return
  publishToPlatform(db, 'team:' + auditId, 'team', message[0], message[1], '/superadmin/team', false, now)
}

const BILLING_EVENTS = Object.freeze({
  'subscription.trial_started': ['Período de teste iniciado', 'O acesso de teste de uma empresa foi registrado.'],
  'subscription.courtesy_granted': ['Licença de cortesia concedida', 'Uma licença administrativa de cortesia foi registrada.'],
  'subscription.canceled': ['Licença cancelada', 'Uma licença de empresa foi cancelada.'],
  'subscription.suspended_manually': ['Licença suspensa manualmente', 'O acesso da licença de uma empresa foi suspenso.'],
  'subscription.expired': ['Licença suspensa', 'Uma empresa teve a licença suspensa pelo prazo configurado.'],
  'subscription.grace_extended': ['Prazo de recuperação estendido', 'Uma empresa recebeu extensão de prazo de recuperação.'],
  'billing_plan.created': ['Novo plano cadastrado', 'Um novo plano administrativo foi registrado.'],
  'billing_plan.updated': ['Plano atualizado', 'As condições de um plano administrativo foram atualizadas.'],
  'billing_plan.archived': ['Plano arquivado', 'Um plano foi arquivado para novas contratações.'],
})
const RECOVERY_EVENTS = Object.freeze({
  expiry_soon: ['Licença próxima do vencimento', 'Uma licença cadastrada se aproxima da data de vencimento.'],
  grace_period: ['Licença em período de recuperação', 'Uma licença está dentro do período de recuperação configurado.'],
  access_suspended: ['Acesso de empresa suspenso', 'Uma licença atingiu o prazo de suspensão.'],
})

export function notifyBillingEvent(db, eventId, event, now = Date.now()) {
  const message = BILLING_EVENTS[event]
  if (!message) return
  publishToPlatform(db, 'billing:' + eventId, 'billing', message[0], message[1], '/superadmin/financeiro', true, now)
}
export function notifyBillingRecovery(db, noticeId, kind, now = Date.now()) {
  const message = RECOVERY_EVENTS[kind]
  if (!message) return
  publishToPlatform(db, 'recovery:' + noticeId, 'billing', message[0], message[1], '/superadmin/financeiro', true, now)
}

const SECURITY_EVENTS = Object.freeze({
  'auth.password_changed': ['Senha de acesso alterada', 'A senha da sua conta foi atualizada.'],
  'auth.mfa_enabled': ['Autenticador ativado', 'A verificação em duas etapas foi ativada na sua conta.'],
  'auth.mfa_disabled': ['Autenticador desativado', 'A verificação em duas etapas foi desativada na sua conta.'],
  'auth.mfa_recovery_rotated': ['Códigos de recuperação renovados', 'Os códigos de recuperação da sua conta foram renovados.'],
  'auth.mfa_recovery_requested': ['Recuperação de autenticador solicitada', 'Uma recuperação do autenticador da sua conta foi solicitada e aguarda aprovação.'],
  'auth.mfa_recovery_approved': ['Recuperação de autenticador aprovada', 'A recuperação do autenticador da sua conta foi aprovada por outro Superadmin.'],
  'auth.mfa_recovery_executed': ['Autenticador desativado por recuperação', 'O autenticador da sua conta foi desativado por uma recuperação aprovada.'],
  'auth.sessions_revoked': ['Sessões encerradas', 'As sessões da sua conta foram encerradas.'],
})
export function notifySecurityAudit(db, auditId, event, userId, now = Date.now()) {
  const message = SECURITY_EVENTS[event]
  if (!message || !userId) return
  publish(db, userId, 'security:' + auditId, 'security', message[0], message[1], '/superadmin/security', now)
}

function publicNotification(row) {
  return {
    id: row.id, category: row.category, title: row.title, body: row.body,
    href: row.href, createdAt: row.created_at, readAt: row.read_at, archivedAt: row.archived_at,
  }
}

export function listNotifications(db, userId, params = new URLSearchParams()) {
  const rawPage = params.get('page') ?? '1'
  const rawLimit = params.get('limit') ?? '20'
  const filter = params.get('filter') ?? 'all'
  const category = params.get('category') ?? 'all'
  if (!/^[1-9]\d{0,5}$/.test(rawPage) || !['10','20','50'].includes(rawLimit) ||
      !FILTERS.has(filter) || (category !== 'all' && !CATEGORIES.has(category)) ||
      [...params.keys()].some(key => !['page','limit','filter','category'].includes(key))) {
    return { error: 'INVALID_FILTERS' }
  }
  // All dynamic SQL fragments are server-owned constants; values stay bound.
  const conditions = ['recipient_id=?']
  const values = [userId]
  if (filter === 'archived') conditions.push('archived_at IS NOT NULL')
  else {
    conditions.push('archived_at IS NULL')
    if (filter === 'unread') conditions.push('read_at IS NULL')
  }
  if (category !== 'all') { conditions.push('category=?'); values.push(category) }
  const where = conditions.join(' AND ')
  const total = db.prepare('SELECT COUNT(*) AS n FROM platform_notifications WHERE '+where).get(...values).n
  const pageCount = Math.max(1, Math.ceil(total / Number(rawLimit)))
  const page = Math.min(Number(rawPage), pageCount)
  const rows = db.prepare('SELECT id,category,title,body,href,created_at,read_at,archived_at ' +
    'FROM platform_notifications WHERE '+where+' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?')
    .all(...values, Number(rawLimit), (page-1)*Number(rawLimit))
  const unread = db.prepare('SELECT COUNT(*) AS n FROM platform_notifications ' +
    'WHERE recipient_id=? AND read_at IS NULL AND archived_at IS NULL').get(userId).n
  return { notifications: rows.map(publicNotification), total, unread, page, pages: pageCount,
    limit: Number(rawLimit), filter, category }
}

export function notificationUnreadCount(db, userId) {
  return { unread: db.prepare('SELECT COUNT(*) AS n FROM platform_notifications ' +
    'WHERE recipient_id=? AND archived_at IS NULL AND read_at IS NULL').get(userId).n }
}

export function updateNotification(db, userId, id, action, now = Date.now()) {
  if (typeof id !== 'string' || !UUID.test(id) || !['read','archive','restore'].includes(action)) {
    return { error: 'INVALID_NOTIFICATION_ACTION' }
  }
  const sql = action === 'read'
    ? 'UPDATE platform_notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient_id=?'
    : action === 'archive'
      ? 'UPDATE platform_notifications SET read_at=COALESCE(read_at,?), archived_at=COALESCE(archived_at,?) WHERE id=? AND recipient_id=?'
      : 'UPDATE platform_notifications SET archived_at=NULL WHERE id=? AND recipient_id=?'
  const params = action === 'archive' ? [now,now,id,userId] :
    action === 'read' ? [now,id,userId] : [id,userId]
  const updated = db.prepare(sql).run(...params).changes
  return { updated: updated === 1, ...notificationUnreadCount(db,userId) }
}

export function bulkUpdateNotifications(db, userId, action, now = Date.now()) {
  if (!['read_all','archive_read'].includes(action)) return { error: 'INVALID_NOTIFICATION_ACTION' }
  const result = action === 'read_all'
    ? db.prepare('UPDATE platform_notifications SET read_at=? WHERE recipient_id=? AND read_at IS NULL AND archived_at IS NULL').run(now,userId)
    : db.prepare('UPDATE platform_notifications SET archived_at=? WHERE recipient_id=? AND read_at IS NOT NULL AND archived_at IS NULL').run(now,userId)
  return { updated: result.changes, ...notificationUnreadCount(db,userId) }
}

// Bounded server storage. This never discards a fresh unread alert.
export function pruneNotifications(db, now = Date.now()) {
  return db.prepare('DELETE FROM platform_notifications WHERE created_at < ?')
    .run(now - RETENTION_MS).changes
}

