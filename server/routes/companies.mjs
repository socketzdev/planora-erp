import { randomUUID } from 'node:crypto'
import { audit } from '../store.mjs'
import { adminFoodPanel } from '../admin-food-panel.mjs'
import {
  adminOverview,
  createCompany,
  listCompanies,
  listCompanyActivity,
  updateCompanyStatus,
  deleteCompany,
  getAdminCompanyDetails,
} from '../admin.mjs'
import { parseCompanyExportFilters, writeCompaniesCsv } from '../integrations.mjs'
import { updateAdminCompanyTimezone, adminTenantSummary } from '../tenancy.mjs'
import { provisionWorkspace, workspaceStatus } from '../provisioning.mjs'
import { ApiError, respond, readJson, requireSameOrigin } from '../http.mjs'
import { requireSuperadmin, badInput } from '../http-session.mjs'

export async function handleCompanyRoutes({ req, res, config, db, path, requestUrl }) {
  const provisionPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/provision$/i.exec(path)
  if (provisionPath && req.method === 'POST') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db,req,config,'write')
    const body = await readJson(req)
    if (Object.keys(body).length !== 0) badInput()
    const result = provisionWorkspace(db,user,provisionPath[1],config)
    if (result.error) {
      const status = result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'COMPANY_NOT_FOUND' ? 404 : 409
      throw new ApiError(status,result.error,'Não foi possível preparar o ambiente.')
    }
    respond(res,result.replayed ? 200 : 201,result)
    return true
  }
  // This is a REAL Food inspection, not a tenant session or owner impersonation.
  // Only authenticated platform administrators may see the selected restaurant.
  const foodPanelPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/food-panel$/i.exec(path)
  if (foodPanelPath && req.method === 'GET') {
    const user=requireSuperadmin(db,req,config)
    const panel=adminFoodPanel(db,foodPanelPath[1])
    if(!panel)throw new ApiError(404,'COMPANY_NOT_FOUND','Empresa não encontrada.')
    db.prepare("INSERT INTO admin_audit(id,actor_id,entity_type,entity_id,event,details_json,created_at) VALUES(?,?,?,?,?,NULL,?)")
      .run(randomUUID(),user.id,'company',panel.companyId,'company.food_panel_viewed',Date.now())
    respond(res,200,{panel})
    return true
  }

  // Explicit, scoped Superadmin inspection. A company UUID alone is never an
  // authorization grant, and this route never creates a tenant session.
  const companyDetailsPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/details$/i.exec(path)
  if (companyDetailsPath && req.method === 'GET') {
    requireSuperadmin(db,req,config)
    const details = getAdminCompanyDetails(db,companyDetailsPath[1])
    if (!details) throw new ApiError(404,'COMPANY_NOT_FOUND','Empresa não encontrada.')
    respond(res,200,{details})
    return true
  }
  const adminSettingsPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/settings$/i.exec(path)
  if (adminSettingsPath && req.method === 'PATCH') {
    requireSameOrigin(req, config)
    const user=requireSuperadmin(db,req,config,'write')
    const body=await readJson(req)
    const result=updateAdminCompanyTimezone(db,user,adminSettingsPath[1],body,config)
    if (result.error) {
      const status=result.error==='UNAUTHENTICATED'?401:result.error==='ADMIN_READ_ONLY'?403:
        result.error==='COMPANY_NOT_FOUND'?404:400
      throw new ApiError(status,result.error,'Não foi possível atualizar o fuso horário.')
    }
    respond(res,200,result)
    return true
  }
  const adminIsolationPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/isolation$/i.exec(path)
  if (adminIsolationPath && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    const details = adminTenantSummary(db, adminIsolationPath[1])
    if (!details) throw new ApiError(404, 'COMPANY_NOT_FOUND', 'Empresa não encontrada.')
    respond(res, 200, { isolation: { ...details, workspace: workspaceStatus(db,details.companyId) } })
    return true
  }
  if (path === '/api/admin/overview' && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    respond(res, 200, adminOverview(db))
    return true
  }
  if (path === '/api/admin/companies/export.csv' && req.method === 'GET') {
    const user = requireSuperadmin(db, req, config)
    const filters = parseCompanyExportFilters(requestUrl.searchParams)
    if (filters.error) throw new ApiError(400, filters.error, 'Filtros inválidos.')
    audit(db, 'admin.companies_exported', user.id)
    await writeCompaniesCsv(db, res, filters)
    return true
  }
  if (path === '/api/admin/companies' && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    const result = listCompanies(db, requestUrl.searchParams)
    if (result.error) throw new ApiError(400, result.error, 'Filtros inválidos.')
    respond(res, 200, result)
    return true
  }
  if (path === '/api/admin/companies' && req.method === 'POST') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    const body = await readJson(req)
    const result = createCompany(db, user, body, config)
    if (result.error) throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : ['ADMIN_READ_ONLY','FORBIDDEN','MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 : result.error === 'IDEMPOTENCY_CONFLICT' ? 409 : 400, result.error, 'Verifique os dados da empresa ou o plano selecionado.')
    respond(res, result.replayed ? 200 : 201, { company: result.company, replayed: Boolean(result.replayed), ...(result.ownerInvitation ? {ownerInvitation:result.ownerInvitation} : {}), ...(result.initialTrial ? {initialTrial:result.initialTrial} : {}) })
    return true
  }
  const activityPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})\/activity$/i.exec(path)
  if (activityPath && req.method === 'GET') {
    requireSuperadmin(db, req, config)
    const result = listCompanyActivity(db, activityPath[1], requestUrl.searchParams)
    if (result.error) {
      const status = result.error === 'COMPANY_NOT_FOUND' ? 404 : 400
      throw new ApiError(status, result.error, 'Não foi possível consultar o histórico.')
    }
    respond(res, 200, result)
    return true
  }
  const companyStatusPath = /^\/api\/admin\/companies\/([a-f0-9-]{36})$/i.exec(path)
  if (companyStatusPath && req.method === 'DELETE') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    const body = await readJson(req)
    const result = deleteCompany(db, user, companyStatusPath[1], body, config)
    if (result.error) {
      const status = result.error === 'UNAUTHENTICATED' ? 401 :
        ['FORBIDDEN', 'ADMIN_READ_ONLY', 'MFA_ENROLLMENT_REQUIRED'].includes(result.error) ? 403 :
        result.error === 'COMPANY_NOT_FOUND' ? 404 :
        ['COMPANY_MUST_BE_INACTIVE', 'COMPANY_HAS_BILLING_RECORDS', 'COMPANY_HAS_FOOD_CASH_RECORDS'].includes(result.error) ? 409 : 400
      const message = result.error === 'COMPANY_MUST_BE_INACTIVE'
        ? 'Desative a empresa antes de excluí-la.' :
        result.error === 'COMPANY_HAS_FOOD_CASH_RECORDS'
          ? 'O histórico de caixa do Planora Food precisa ser preservado.' :
        result.error === 'COMPANY_HAS_BILLING_RECORDS'
        ? 'Esta empresa possui registros financeiros que precisam ser preservados.' :
        result.error === 'COMPANY_NAME_MISMATCH'
        ? 'Digite o nome exato da empresa para confirmar.' :
        'Não foi possível excluir a empresa.'
      throw new ApiError(status, result.error, message)
    }
    respond(res, 200, result)
    return true
  }
  if (companyStatusPath && req.method === 'PATCH') {
    requireSameOrigin(req, config)
    const user = requireSuperadmin(db, req, config, 'write')
    // Larger limit applies ONLY to this authenticated, same-origin branding PATCH.
    // The validator still enforces independent per-image maximums and MIME signatures.
    const body = await readJson(req, 1_500_000)
    const result = updateCompanyStatus(db, user, companyStatusPath[1], body, config)
    if (result.error) {
      throw new ApiError(result.error === 'UNAUTHENTICATED' ? 401 : result.error === 'ADMIN_READ_ONLY' ? 403 : result.error === 'COMPANY_NOT_FOUND' ? 404 : 400, result.error, 'Não foi possível atualizar a empresa.')
    }
    respond(res, 200, result)
    return true
  }
  return false
}
