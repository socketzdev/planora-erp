import { inTransaction } from '../db.mjs'
import { ApiError, clearSessionCookie, readJson, requireSameOrigin, respond } from '../http.mjs'
import {
  requireFreshSensitiveUser,
  requireSensitiveFactor,
  requireUser,
  verifyCurrentPassword,
  badInput,
} from '../http-session.mjs'
import { sessionIsActive } from '../store.mjs'
import { cleanText, foodAccess } from '../food-core.mjs'
import {
  accountDeletionBlocker,
  anonymizeAccountInTransaction,
  anonymizeCustomerInTransaction,
  exportOwnData,
} from '../privacy.mjs'

async function deleteAccount(db, req, res, config, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    !Object.keys(body).every(key => ['password', 'confirmEmail', 'code'].includes(key)) ||
    !Object.hasOwn(body, 'password') || !Object.hasOwn(body, 'confirmEmail')) badInput()
  if (typeof body.password !== 'string' || typeof body.confirmEmail !== 'string' ||
    (body.code !== undefined && typeof body.code !== 'string')) badInput()
  const user = requireUser(db, req, config)
  if (body.confirmEmail !== user.email) {
    throw new ApiError(400, 'EMAIL_MISMATCH', 'Confirme o e-mail exato da conta para excluir.')
  }
  await verifyCurrentPassword(db, req, body, user, config)
  const fresh = requireFreshSensitiveUser(db, req, config, user)
  requireSensitiveFactor(db, req, fresh, body.code, config)
  inTransaction(db, () => {
    const latest = requireFreshSensitiveUser(db, req, config, user)
    const blocker = accountDeletionBlocker(db, latest)
    if (blocker?.code === 'SOLE_PLATFORM_OWNER') {
      throw new ApiError(409, 'SOLE_PLATFORM_OWNER',
        'Você é o único proprietário da plataforma. Transfira a propriedade antes de excluir a conta.')
    }
    if (blocker?.code === 'LAST_COMPANY_OWNER') {
      throw new ApiError(409, 'LAST_COMPANY_OWNER',
        'Você é o único proprietário de uma empresa ativa. Transfira a propriedade antes de excluir a conta.')
    }
    anonymizeAccountInTransaction(db, latest)
  })
  clearSessionCookie(res, config)
  respond(res, 200, { deleted: true, message: 'Conta excluída e dados pessoais anonimizados.' })
}

export async function handlePrivacyRoutes({ req, res, config, db, path }) {
  if (!path.startsWith('/api/auth/privacy/')) return false
  if (req.method === 'GET' && path === '/api/auth/privacy/export') {
    const user = requireUser(db, req, config)
    respond(res, 200, exportOwnData(db, user))
    return true
  }
  if (req.method === 'POST' && path === '/api/auth/privacy/delete-account') {
    requireSameOrigin(req, config)
    const body = await readJson(req)
    await deleteAccount(db, req, res, config, body)
    return true
  }
  if (req.method !== 'GET' && req.method !== 'POST') { respond(res, 405, { code: 'METHOD_NOT_ALLOWED' }); return true }
  respond(res, 404, { code: 'NOT_FOUND' })
  return true
}

export async function handleFoodPrivacyRoutes({ req, res, config, db, path }) {
  const match = /^\/api\/tenants\/([a-f0-9-]{36})\/food\/privacy\/anonymize-customer$/i.exec(path)
  if (!match) return false
  const companyId = match[1]
  if (req.method !== 'POST') { respond(res, 405, { code: 'METHOD_NOT_ALLOWED' }); return true }
  requireSameOrigin(req, config)
  const body = await readJson(req)
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).join(',') !== 'customerName') badInput()
  const customerName = cleanText(body.customerName, 80, 1)
  if (!customerName) badInput()
  const user = requireUser(db, req, config)
  const result = inTransaction(db, () => {
    if (!sessionIsActive(db, user.sessionToken, user.id)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Faça login novamente.')
    }
    const access = foodAccess(db, user, companyId, ['owner', 'manager'])
    if (access.error) throw new ApiError(access.status ?? 400, access.error, 'Operação não permitida.')
    const anonymized = anonymizeCustomerInTransaction(db, companyId, user.id, customerName)
    if (!anonymized) throw new ApiError(404, 'CUSTOMER_NOT_FOUND', 'Nenhum pedido ou comanda com esse nome exato.')
    return anonymized
  })
  respond(res, 200, { anonymized: result })
  return true
}
