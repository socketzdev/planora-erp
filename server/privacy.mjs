import { randomBytes } from 'node:crypto'
import { audit } from './store.mjs'
import { foodEvent } from './food-core.mjs'

// LGPD (Lei 13.709/2018) — direitos do titular: acesso (art. 18, II) e
// eliminação (art. 18, VI). Nenhuma migração de schema nova: os pedidos usam
// as tabelas existentes (auth_audit / food_events) como trilha de auditoria.
// Segredos (hashes de senha/MFA/sessão, tokens) nunca são serializados.

export const ANONYMIZED_CUSTOMER_NAME = 'Cliente removido (LGPD)'
export const ANONYMIZED_ACCOUNT_DOMAIN = 'anonimo.planora.local'

// Exportação dos dados do próprio titular. Apenas metadados de eventos:
// nenhum detalhe de pedido/evento (que pode conter dados de terceiros),
// nenhum hash, segredo, token ou código de recuperação.
export function exportOwnData(db, user) {
  const account = db.prepare(
    'SELECT id, email, role, platform_role, whatsapp_phone, created_at, password_changed_at, ' +
    'CASE WHEN mfa_secret_cipher IS NOT NULL THEN 1 ELSE 0 END AS mfa_enabled ' +
    'FROM users WHERE id = ?'
  ).get(user.id)
  const sessions = db.prepare(
    'SELECT created_at, last_seen_at, idle_until, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC'
  ).all(user.id).map(row => ({
    createdAt: row.created_at, lastSeenAt: row.last_seen_at,
    idleUntil: row.idle_until, expiresAt: row.expires_at,
  }))
  const memberships = db.prepare(
    'SELECT m.company_id AS companyId, c.name AS companyName, m.permission, m.tenant_role AS tenantRole, m.created_at AS createdAt ' +
    'FROM company_memberships m JOIN companies c ON c.id = m.company_id WHERE m.user_id = ? ORDER BY c.name'
  ).all(user.id)
  const invitationsReceived = db.prepare(
    'SELECT company_id AS companyId, tenant_role AS tenantRole, created_at AS createdAt, expires_at AS expiresAt, ' +
    'revoked_at AS revokedAt, consumed_at AS consumedAt FROM company_invitations WHERE email = ? ORDER BY created_at DESC'
  ).all(user.email)
  const platformInvitationsReceived = db.prepare(
    'SELECT platform_role AS platformRole, created_at AS createdAt, expires_at AS expiresAt, ' +
    'revoked_at AS revokedAt, consumed_at AS consumedAt FROM platform_admin_invitations WHERE email = ? ORDER BY created_at DESC'
  ).all(user.email)
  const authEvents = db.prepare(
    'SELECT event, created_at AS createdAt FROM auth_audit WHERE user_id = ? ORDER BY created_at DESC LIMIT 500'
  ).all(user.id)
  const foodEvents = db.prepare(
    'SELECT company_id AS companyId, event, entity_id AS entityId, created_at AS createdAt ' +
    'FROM food_events WHERE actor_id = ? ORDER BY created_at DESC LIMIT 500'
  ).all(user.id)
  return {
    exportedAt: new Date().toISOString(),
    account: account ? {
      id: account.id, email: account.email, role: account.role,
      platformRole: account.platform_role, whatsappPhone: account.whatsapp_phone,
      createdAt: account.created_at, passwordChangedAt: account.password_changed_at,
      mfaEnabled: Boolean(account.mfa_enabled),
    } : null,
    sessions,
    memberships,
    invitationsReceived,
    platformInvitationsReceived,
    authEvents,
    foodEvents,
  }
}

// Fail-closed: a exclusão nunca pode deixar a plataforma sem dono nem uma
// empresa ativa sem proprietário. Retorna null quando a exclusão pode prosseguir.
export function accountDeletionBlocker(db, user) {
  if (user.role === 'superadmin' && user.platform_role === 'owner') {
    const owners = db.prepare(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'superadmin' AND platform_role = 'owner' AND active = 1"
    ).get().total
    if (owners <= 1) return { code: 'SOLE_PLATFORM_OWNER' }
  }
  const owned = db.prepare(
    "SELECT m.company_id AS companyId FROM company_memberships m JOIN companies c ON c.id = m.company_id " +
    "WHERE m.user_id = ? AND m.permission = 'owner' AND c.status = 'active'"
  ).all(user.id)
  for (const row of owned) {
    const owners = db.prepare(
      "SELECT COUNT(*) AS total FROM company_memberships m JOIN users u ON u.id = m.user_id " +
      "WHERE m.company_id = ? AND m.permission = 'owner' AND u.active = 1"
    ).get(row.companyId).total
    if (owners <= 1) return { code: 'LAST_COMPANY_OWNER', companyId: row.companyId }
  }
  return null
}

// Exclusão por anonimização, dentro da transação do chamador. A linha do
// usuário permanece (anônima e inativa) para preservar as chaves estrangeiras
// RESTRICT (empresas criadas, comandas, eventos) e a trilha de auditoria.
// O evento auth.account_deleted é registrado por último, após a limpeza,
// para que a notificação de segurança não recrie dados do titular.
export function anonymizeAccountInTransaction(db, user) {
  const anonymousEmail = `excluido-${randomBytes(8).toString('hex')}@${ANONYMIZED_ACCOUNT_DOMAIN}`
  db.prepare(
    'UPDATE users SET email = ?, active = 0, password_hash = ?, ' +
    'mfa_secret_cipher = NULL, mfa_pending_cipher = NULL, mfa_pending_until = NULL, ' +
    'mfa_last_step = -1, whatsapp_phone = NULL WHERE id = ?'
  ).run(anonymousEmail, 'deleted', user.id)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
  db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(user.id)
  db.prepare('DELETE FROM whatsapp_outbox WHERE challenge_id IN (SELECT id FROM whatsapp_challenges WHERE user_id = ?)')
    .run(user.id)
  db.prepare('DELETE FROM whatsapp_challenges WHERE user_id = ?').run(user.id)
  db.prepare('DELETE FROM platform_notifications WHERE recipient_id = ?').run(user.id)
  db.prepare('DELETE FROM platform_notification_preferences WHERE user_id = ?').run(user.id)
  db.prepare('DELETE FROM company_memberships WHERE user_id = ?').run(user.id)
  db.prepare('DELETE FROM company_invitations WHERE email = ?').run(user.email)
  db.prepare('DELETE FROM platform_admin_invitations WHERE email = ?').run(user.email)
  audit(db, 'auth.account_deleted', user.id)
  return { anonymousEmail }
}

// Anonimização de cliente Food, dentro da transação do chamador. O nome é
// comparado exatamente (após normalização de espaços); valores, itens, datas,
// status, pagamentos e turnos de caixa não são tocados — seguro em pedidos
// pagos e turnos encerrados. A auditoria registra apenas contagens, nunca o nome.
export function anonymizeCustomerInTransaction(db, companyId, actorId, customerName) {
  const orders = db.prepare(
    'UPDATE food_orders SET customer_name = ?, delivery_address = NULL WHERE company_id = ? AND customer_name = ?'
  ).run(ANONYMIZED_CUSTOMER_NAME, companyId, customerName)
  const checks = db.prepare(
    'UPDATE food_checks SET guest_name = ? WHERE company_id = ? AND guest_name = ?'
  ).run(ANONYMIZED_CUSTOMER_NAME, companyId, customerName)
  if (orders.changes === 0 && checks.changes === 0) return null
  foodEvent(db, companyId, actorId, 'food.customer_anonymized', companyId,
    { orders: orders.changes, checks: checks.changes })
  return { orders: orders.changes, checks: checks.changes }
}
