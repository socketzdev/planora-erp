import { createHash, randomUUID } from 'node:crypto'
import { inTransaction } from './db.mjs'
import { tenantContext } from './tenancy.mjs'
import { sessionIsActive } from './store.mjs'
import { accessForCompany } from './subscriptions.mjs'

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const MANAGERS = ['owner','manager']
export const SERVICE = ['owner','manager','waiter']
export const PRINT_OPERATORS = ['owner','manager','cashier']

// Opaque, server-only delegation marker. An HTTP client cannot construct this
// symbol. Only routes/food.mjs sets it AFTER requireSuperadmin and tenant ID
// agreement. It never creates/changes memberships or impersonates an owner.
const ADMIN_FOOD_SCOPE = Symbol('planora.admin.food.company')
export function scopedAdminFoodActor(admin, companyId) {
  return {...admin, [ADMIN_FOOD_SCOPE]: companyId}
}


export function failure(error, status = 400) { return { error, status } }

export function isBody(body, allowed, required = []) {
  return Boolean(body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).every(key => allowed.includes(key)) &&
    required.every(key => Object.hasOwn(body,key)))
}
export function cleanText(value, max = 80, min = 1) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) return null
  const text = value.replace(/\s+/g,' ').trim()
  return text.length >= min && text.length <= max ? text : null
}
export function positiveInt(value, max = 1000000) {
  return Number.isSafeInteger(value) && value > 0 && value <= max
}

export function foodEvent(db, companyId, actorId, event, entityId, detail = {}, now = Date.now()) {
  db.prepare('INSERT INTO food_events(company_id,id,actor_id,event,entity_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(companyId,randomUUID(),actorId,event,entityId,JSON.stringify(detail),now)
}

// A global Superadmin role is not a tenant bypass. Membership and account state
// must be validated on every read, and AGAIN inside the write transaction.
export function foodAccess(db, user, companyId, allowed = null) {
  if (!UUID.test(companyId)) return failure('TENANT_NOT_FOUND',404)
  if (user?.[ADMIN_FOOD_SCOPE] === companyId) {
    const company=db.prepare(
      "SELECT id,name,setup_status FROM companies WHERE id=? AND status='active'"
    ).get(companyId)
    if (!company) return failure('TENANT_NOT_FOUND',404)
    if (allowed && !allowed.includes('owner')) return failure('FOOD_FORBIDDEN',403)
    return {tenant:{
      companyId:company.id,name:company.name,role:'owner',permission:'owner',
      setupStatus:company.setup_status,administrativeAccess:true
    }}
  }
  const tenant = tenantContext(db,user,companyId)
  if (!tenant) return failure('TENANT_NOT_FOUND',404)
  if (allowed && !allowed.includes(tenant.role)) return failure('FOOD_FORBIDDEN',403)
  return { tenant }
}

export function foodWrite(db, user, companyId, roles, operation, body, perform, replayError = null) {
  if (!isBody(body,Object.keys(body || {}),['idempotencyKey']) || !UUID.test(body.idempotencyKey))
    return failure('INVALID_FOOD_OPERATION')
  return inTransaction(db, () => {
    if (!sessionIsActive(db,user.sessionToken,user.id)) return failure('UNAUTHENTICATED',401)
    const access = foodAccess(db,user,companyId,roles)
    if (access.error) return access
    const hasWorkspace = db.prepare('SELECT 1 FROM food_workspaces WHERE company_id=?').get(companyId)
    if (!hasWorkspace || access.tenant.setupStatus !== 'ready') return failure('FOOD_NOT_PROVISIONED',409)
    const fingerprint = createHash('sha256').update(JSON.stringify([operation,body])).digest('hex')
    const existing = db.prepare('SELECT fingerprint,response_json FROM food_operation_keys WHERE company_id=? AND operation_id=?')
      .get(companyId,body.idempotencyKey)
    if (existing) {
      if (existing.fingerprint !== fingerprint) return failure('IDEMPOTENCY_CONFLICT',409)
      if (replayError) return failure(replayError,409)
      return JSON.parse(existing.response_json)
    }
    // A committed command may be acknowledged after the license expires:
    // this is a read-only replay, NOT permission for a new mutation.
    if (!accessForCompany(db,companyId).canWrite) return failure('FOOD_LICENSE_REQUIRED',403)

    const result = perform({ companyId,actorId:user.id,role:access.tenant.role,now:Date.now() })
    if (result.error) return result
    db.prepare('INSERT INTO food_operation_keys(company_id,operation_id,fingerprint,response_json,created_at) VALUES(?,?,?,?,?)')
      .run(companyId,body.idempotencyKey,fingerprint,JSON.stringify(result),Date.now())
    return result
  })
}
