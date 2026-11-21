import {
  listNotifications,
  notificationUnreadCount,
  notificationPreferences,
  updateNotification,
  bulkUpdateNotifications,
  updateNotificationPreferences,
} from '../notifications.mjs'
import { ApiError, respond, readJson, requireSameOrigin } from '../http.mjs'
import { requireSuperadmin } from '../http-session.mjs'

export async function handleNotificationRoutes({ req, res, config, db, path, requestUrl }) {
  // This is a private, Superadmin-only inbox. Personal read/archive actions
  // are permitted to viewers; platform writes/roles remain owner-controlled.
  const inboxRoute = /^\/api\/admin\/notifications(?:\/(count|preferences|bulk|[a-f0-9-]{36}))?$/i.exec(path)
  if (inboxRoute) {
    const user = requireSuperadmin(db, req, config)
    const kind = inboxRoute[1] ?? null
    if (req.method === 'GET') {
      if (kind === null) {
        const result = listNotifications(db, user.id, requestUrl.searchParams)
        if (result.error) throw new ApiError(400, result.error, 'Filtros de notificações inválidos.')
        respond(res, 200, result)
        return true
      }
      if (kind === 'count') { respond(res, 200, notificationUnreadCount(db,user.id)); return true }
      if (kind === 'preferences') { respond(res, 200, {preferences:notificationPreferences(db,user.id)}); return true }
      throw new ApiError(404, 'NOT_FOUND', 'Notificação não encontrada.')
    }
    if ((kind === 'preferences' && req.method === 'PATCH') ||
        (kind === 'bulk' && req.method === 'POST') ||
        (kind !== null && kind !== 'count' && kind !== 'bulk' && kind !== 'preferences' && req.method === 'PATCH')) {
      requireSameOrigin(req, config)
      const body = await readJson(req)
      // Revalidate after the async body read to prevent using a session
      // revoked while a mutation was in flight.
      const fresh = requireSuperadmin(db,req,config)
      if (fresh.id !== user.id) throw new ApiError(401,'UNAUTHENTICATED','Faça login novamente.')
      let result
      if (kind === 'preferences') {
        result = updateNotificationPreferences(db,user.id,body)
      } else {
        if (Object.keys(body).join(',') !== 'action' || typeof body.action !== 'string')
          throw new ApiError(400,'INVALID_NOTIFICATION_ACTION','Ação de notificação inválida.')
        result = kind === 'bulk'
          ? bulkUpdateNotifications(db,user.id,body.action)
          : updateNotification(db,user.id,kind,body.action)
      }
      if (result.error) throw new ApiError(400,result.error,'Não foi possível atualizar as notificações.')
      respond(res,200,result)
      return true
    }
    throw new ApiError(405,'METHOD_NOT_ALLOWED','Operação de notificações não permitida.')
  }
  return false
}
