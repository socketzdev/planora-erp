import {
  ApiError,
  respond,
  readJson,
  requireSameOrigin,
} from '../http.mjs'
import { requireSuperadmin } from '../http-session.mjs'
import {
  approveMfaRecoveryRequest,
  cancelMfaRecoveryRequest,
  listMfaRecoveryRequests,
} from '../mfa-recovery.mjs'

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function recoveryError(error) {
  switch (error) {
    case 'MFA_RECOVERY_NOT_FOUND': throw new ApiError(404, error, 'Solicitação de recuperação não encontrada.')
    case 'MFA_RECOVERY_NOT_PENDING': throw new ApiError(409, error, 'Solicitação de recuperação não está pendente.')
    case 'MFA_RECOVERY_NOT_APPROVED': throw new ApiError(409, error, 'Solicitação de recuperação não foi aprovada.')
    case 'MFA_RECOVERY_TOO_SOON': throw new ApiError(409, error, 'Aguarde o tempo mínimo antes da aprovação.')
    case 'MFA_RECOVERY_SAME_APPROVER': throw new ApiError(403, error, 'O aprovador deve ser diferente do solicitante.')
    case 'MFA_RECOVERY_SELF_APPROVAL': throw new ApiError(403, error, 'O aprovador não pode ser o titular da conta.')
    default: throw new ApiError(400, error, 'Solicitação de recuperação inválida.')
  }
}

// GET /api/admin/mfa-recovery — list requests (Superadmin, read).
// POST /api/admin/mfa-recovery/:id/approve — second-Superadmin approval
//   with password + MFA re-authentication (body: { password, code }).
// POST /api/admin/mfa-recovery/:id/cancel — cancel a pending/approved
//   request (Superadmin, write). Execution stays CLI-only.
export async function handleMfaRecoveryRoutes({ req, res, config, db, path }) {
  if (!path.startsWith('/api/admin/mfa-recovery')) return false
  if (req.method === 'GET' && path === '/api/admin/mfa-recovery') {
    requireSuperadmin(db, req, config, 'read')
    respond(res, 200, { requests: listMfaRecoveryRequests(db) })
    return true
  }
  if (req.method !== 'POST') { respond(res, 405, { code: 'METHOD_NOT_ALLOWED' }); return true }
  const match = path.match(/^\/api\/admin\/mfa-recovery\/([^/]+)\/(approve|cancel)$/)
  if (!match || !REQUEST_ID.test(match[1])) { respond(res, 404, { code: 'NOT_FOUND' }); return true }
  requireSameOrigin(req, config)
  const body = await readJson(req)
  const [, id, action] = match
  if (action === 'approve') {
    const approver = requireSuperadmin(db, req, config, 'write')
    if (typeof body.password !== 'string' || (body.code !== undefined && typeof body.code !== 'string')) {
      throw new ApiError(400, 'INVALID_INPUT', 'Informe a senha atual e o código do autenticador.')
    }
    const result = await approveMfaRecoveryRequest(db, req, config, { id, approver, body })
    if (result.error) recoveryError(result.error)
    respond(res, 200, { request: result.request })
    return true
  }
  const actor = requireSuperadmin(db, req, config, 'write')
  const result = cancelMfaRecoveryRequest(db, { id, actorId: actor.id })
  if (result.error) recoveryError(result.error)
  respond(res, 200, { request: result.request })
  return true
}
