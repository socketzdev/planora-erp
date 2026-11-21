import { billingOverview, changeSubscription } from '../subscriptions.mjs'
import { grantRecoveryGrace } from '../billing-recovery.mjs'
import { saveBillingPlan, archiveBillingPlan, listBillingPlans } from '../billing-plans.mjs'
import { ApiError, respond, readJson, requireSameOrigin } from '../http.mjs'
import { requireSuperadmin } from '../http-session.mjs'

export async function handleBillingRoutes({ req, res, config, db, path, requestUrl }) {
  if (path === '/api/admin/billing' && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    const numeric = (key, fallback) => {
      const value = requestUrl.searchParams.get(key)
      return value === null ? fallback : /^[1-9][0-9]*$/.test(value) ? Number(value) : NaN
    }
    const result = billingOverview(db, {
      page: numeric('page', 1),
      limit: numeric('limit', 25),
      search: requestUrl.searchParams.get('search') ?? '',
    })
    if (result.error) throw new ApiError(400, result.error, 'Filtros inválidos.')
    respond(res, 200, result)
    return true
  }
  if (path === '/api/admin/billing/plans' && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    respond(res, 200, {plans:listBillingPlans(db)})
    return true
  }
  const planPath = new RegExp('^/api/admin/billing/plans/([a-z][a-z0-9-]{2,23})(?:/(archive))?$').exec(path)
  if ((path === '/api/admin/billing/plans' && req.method === 'POST') ||
    (planPath && ((req.method === 'PATCH' && !planPath[2]) ||
      (req.method === 'POST' && planPath[2] === 'archive')))) {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    const body = await readJson(req)
    let result
    if (planPath?.[2] === 'archive') {
      result = Object.keys(body).length === 1 ?
        archiveBillingPlan(db,user,planPath[1],body.expectedVersion,config) :
        {error:'INVALID_PLAN'}
    } else {
      if (planPath && body.code !== undefined && body.code !== planPath[1])
        throw new ApiError(400,'INVALID_PLAN','Código do plano não corresponde à URL.')
      if ((planPath && body.expectedVersion === undefined) ||
        (!planPath && body.expectedVersion !== undefined)) {
        throw new ApiError(400,'INVALID_PLAN','Informe a versão correta do plano.')
      }
      result = saveBillingPlan(db,user,planPath ? {...body,code:planPath[1]} : body,config)
    }
    if (result.error) {
      const status = result.error === 'UNAUTHENTICATED' ? 401 :
        ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
        result.error === 'PLAN_NOT_FOUND' ? 404 :
        ['PLAN_EXISTS','PLAN_ARCHIVED','PLAN_VERSION_CONFLICT','LAST_PLAN'].includes(result.error) ? 409 : 400
      throw new ApiError(status,result.error,'Não foi possível alterar o catálogo.')
    }
    respond(res,planPath?200:201,result)
    return true
  }
  if (path === '/api/admin/billing/recovery/grace' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    const body = await readJson(req)
    const result = grantRecoveryGrace(db, user, body, config)
    if (result.error) {
      const status = result.error === 'UNAUTHENTICATED' ? 401 :
        ['FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
        result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
        ['IDEMPOTENCY_CONFLICT','GATEWAY_MANAGED','GRACE_ALREADY_GRANTED','SUBSCRIPTION_CANCELED','RECOVERY_WINDOW_CLOSED'].includes(result.error) ? 409 : 400
      throw new ApiError(status, result.error, 'Não foi possível prorrogar a licença.')
    }
    respond(res, 200, result)
    return true
  }
  if (path === '/api/admin/billing/subscriptions' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    const body = await readJson(req)
    const result = changeSubscription(db, user, body, config)
    if (result.error) {
      if (result.error === 'LICENSE_ALREADY_ACTIVE')
        throw new ApiError(409, result.error, 'A empresa já tem uma licença vigente.')
      if (result.error === 'SUBSCRIPTION_CANCELED')
        throw new ApiError(409, result.error, 'A licença já foi cancelada.')
      if (result.error === 'SUBSCRIPTION_NOT_SUSPENDABLE')
        throw new ApiError(409, result.error, 'A empresa precisa estar ativa e ter uma licença vigente para suspender.')
      const status = result.error === 'UNAUTHENTICATED' ? 401 :
        ['FORBIDDEN', 'ADMIN_READ_ONLY', 'MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
        result.error === 'COMPANY_NOT_FOUND' || result.error === 'SUBSCRIPTION_NOT_FOUND' ? 404 :
        ['IDEMPOTENCY_CONFLICT', 'TRIAL_ALREADY_USED', 'GATEWAY_MANAGED'].includes(result.error) ? 409 : 400
      throw new ApiError(status, result.error, 'Não foi possível alterar a assinatura.')
    }
    respond(res, 200, result)
    return true
  }
  return false
}
