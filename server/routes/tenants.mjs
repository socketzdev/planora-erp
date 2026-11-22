import {
  tenantContext,
  listAccessibleCompanies,
  readTenantSettings,
  updateTenantSettings,
} from '../tenancy.mjs'
import { teamActor, listTeam, createInvitation, changeMember, cancelInvitation } from '../team.mjs'
import { workspaceStatus } from '../provisioning.mjs'
import { ApiError, respond, readJson, requireSameOrigin } from '../http.mjs'
import { requireUser, requireSuperadmin, badInput } from '../http-session.mjs'

export async function handleTenantRoutes({ req, res, config, db, path }) {
  // Only explicitly enrolled members can read tenant-private data.
  // Tenant resources never use Superadmin privilege as an implicit bypass.
  if (path === '/api/tenants' && req.method === 'GET') {
    const user = requireUser(db, req, config)
    respond(res, 200, { companies: listAccessibleCompanies(db, user) })
    return true
  }

  // The same team service powers Superadmin and company owners/managers.
  // A platform admin may manage membership, but has no bypass to tenant-private data.
  const teamRoute = /^\/api\/(admin\/companies|tenants)\/([a-f0-9-]{36})\/team(?:\/(members|invitations)\/([a-f0-9-]{36}|[a-f0-9]{64}))?$/i.exec(path)
  if (teamRoute && ['GET','POST','PATCH','DELETE'].includes(req.method)) {
    const adminRoute = teamRoute[1]==='admin/companies'
    const user = adminRoute ? requireSuperadmin(db,req,config,req.method==='GET'?'read':'write') : requireUser(db,req,config)
    const actor = teamActor(db, adminRoute ? { ...user, requireMfa: config.mode === 'production' } : user, teamRoute[2], adminRoute)
    if (!actor) throw new ApiError(404,'TEAM_NOT_FOUND','Equipe não encontrada.')
    const action = teamRoute[3] ?? null, targetId = teamRoute[4] ?? null
    if (req.method === 'GET' && !action) {
      respond(res,200,listTeam(db,actor.companyId))
      return true
    }
    if (req.method !== 'GET') requireSameOrigin(req, config)
    let result
    if (req.method==='POST' && !action) {
      const body = await readJson(req)
      result = createInvitation(db,actor,body)
      if (result.invitation) { respond(res,201,result); return true }
    } else if (req.method==='PATCH' && action==='members' && targetId?.length===36) {
      const body = await readJson(req)
      if (!body || Object.keys(body).length!==1 || typeof body.role!=='string') badInput()
      result = changeMember(db,actor,targetId,body.role)
    } else if (req.method==='DELETE' && action==='members' && targetId?.length===36) {
      result = changeMember(db,actor,targetId,null)
    } else if (req.method==='DELETE' && action==='invitations' && targetId?.length===64) {
      result = cancelInvitation(db,actor,targetId)
    } else {
      throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação indisponível.')
    }
    if (result.error) {
      const code = result.error
      const status = code==='UNAUTHENTICATED' ? 401 : code==='TEAM_FORBIDDEN' || code==='TEAM_SELF_CHANGE_FORBIDDEN' ? 403 :
        code==='MEMBER_NOT_FOUND' || code==='INVITE_UNAVAILABLE' ? 404 :
        code==='ALREADY_MEMBER' || code==='LAST_OWNER' || code==='LICENSE_USER_LIMIT' ? 409 :
        code==='INVITE_LIMIT' ? 429 : 400
      throw new ApiError(status,code,code==='LICENSE_USER_LIMIT' ? 'O plano atingiu o limite de usuários desta empresa.' : 'Não foi possível atualizar a equipe.')
    }
    respond(res,200,result)
    return true
  }
  const tenantWorkspacePath = /^\/api\/tenants\/([a-f0-9-]{36})\/workspace$/i.exec(path)
  if (tenantWorkspacePath && req.method === 'GET') {
    const user = requireUser(db,req,config)
    const tenant = tenantContext(db,user,tenantWorkspacePath[1])
    if (!tenant) throw new ApiError(404,'TENANT_NOT_FOUND','Empresa não encontrada.')
    respond(res,200,{workspace:workspaceStatus(db,tenant.companyId)})
    return true
  }
  const tenantSettingsPath = /^\/api\/tenants\/([a-f0-9-]{36})\/settings$/i.exec(path)
  if (tenantSettingsPath && (req.method === 'GET' || req.method === 'PATCH')) {
    if (req.method === 'PATCH') requireSameOrigin(req, config)
    const user = requireUser(db, req, config)
    const tenant = tenantContext(db, user, tenantSettingsPath[1])
    // Use the same 404 for nonexistent or inaccessible company IDs.
    if (!tenant) throw new ApiError(404, 'TENANT_NOT_FOUND', 'Empresa não encontrada.')
    if (req.method === 'GET') {
      const settings = readTenantSettings(db, tenant)
      if (!settings) throw new ApiError(404, 'TENANT_SETTINGS_NOT_FOUND', 'Configuração indisponível.')
      respond(res, 200, { settings })
    } else {
      const body = await readJson(req)
      const result = updateTenantSettings(db, tenant, user, body)
      if (result.error) {
        const code = result.error
        const status = code === 'UNAUTHENTICATED' ? 401 : code === 'TENANT_READ_ONLY' ? 403 : code === 'TENANT_NOT_FOUND' ||
          code === 'TENANT_SETTINGS_NOT_FOUND' ? 404 : 400
        throw new ApiError(status, code, 'Não foi possível atualizar as configurações.')
      }
      respond(res, 200, result)
    }
    return true
  }
  return false
}
