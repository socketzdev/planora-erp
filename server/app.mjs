import { createServer } from 'node:http'
import { pruneOldData } from './store.mjs'
import { whatsappEnabled, dispatchWhatsappOutbox } from './whatsapp.mjs'
import { expireSubscriptions } from './subscriptions.mjs'
import { queueRecoveryNotices } from './billing-recovery.mjs'
import { ApiError, respond } from './http.mjs'
import { handleNotificationRoutes } from './routes/notifications.mjs'
import { handleTenantInvitationRoutes } from './routes/tenant-invitations.mjs'
import { handlePlatformTeamRoutes } from './routes/platform-team.mjs'
import { handleTenantRoutes } from './routes/tenants.mjs'
import { handleFoodRoutes } from './routes/food.mjs'
import { handleBillingRoutes } from './routes/billing.mjs'
import { handleCompanyRoutes } from './routes/companies.mjs'
import { handleAuthRoutes } from './routes/auth.mjs'

export function createApiServer({ config, db }) {
  const maintenanceTimer = setInterval(() => {
    try { pruneOldData(db) }
    catch { console.error('Planora data retention cleanup failed; will retry.') }
  }, 15 * 60_000)
  maintenanceTimer.unref()
  // Outbox is persistent. Periodic dispatch resumes OTP sends after restart
  // without ever waiting for Meta inside a public login HTTP request.
  let dispatching = false
  const outboxTimer = whatsappEnabled(config) ? setInterval(() => {
    if (dispatching) return
    dispatching = true
    void dispatchWhatsappOutbox(db, config)
      .catch(() => { /* Transient SQLite error: retry on the next poll. */ })
      .finally(() => { dispatching = false })
  }, config.mode === 'test' ? 10 : 400) : null
  outboxTimer?.unref()
  // Licenses expire even without payment-provider webhooks. Access checks are
  // time-derived too, so a paused worker never extends an expired license.
  const billingTimer = setInterval(() => {
    try { expireSubscriptions(db); queueRecoveryNotices(db) }
    catch { /* Retry on next tick; never grant access on worker failure. */ }
  }, 60_000)
  billingTimer.unref()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    if (config.mode === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    try {
      const requestUrl = new URL(req.url ?? '/', 'http://localhost')
      const path = requestUrl.pathname
      if (path === '/api/health' && req.method === 'GET') {
        db.prepare('SELECT 1').get()
        respond(res, 200, { ok: true })
        return
      }
      const context = { req, res, config, db, path, requestUrl }
      const lowerPath = path.toLowerCase()
      if (lowerPath.startsWith('/api/admin/notifications') && await handleNotificationRoutes(context)) return
      if (lowerPath.startsWith('/api/team/invitations/') && await handleTenantInvitationRoutes(context)) return
      if ((lowerPath.startsWith('/api/platform/invitations/') || lowerPath.startsWith('/api/admin/team')) &&
          await handlePlatformTeamRoutes(context)) return
      if (lowerPath.startsWith('/api/tenants/') && await handleFoodRoutes(context)) return
      if ((lowerPath.startsWith('/api/tenants') || lowerPath.startsWith('/api/admin/companies/')) &&
          await handleTenantRoutes(context)) return
      if (path.startsWith('/api/admin/billing') && await handleBillingRoutes(context)) return
      if ((lowerPath.startsWith('/api/admin/companies') || path === '/api/admin/overview') &&
          await handleCompanyRoutes(context)) return
      if (path.startsWith('/api/auth/')) {
        await handleAuthRoutes(context)
        return
      }
      respond(res, 404, { code: 'NOT_FOUND', message: 'Rota da API não encontrada. Confira se o backend está atualizado e o proxy /api está correto.' })
    } catch (error) {
      if (error instanceof ApiError) { respond(res, error.status, { code: error.code, message: error.message }); return }
      if (error?.code === 'ABORT_ERR' || error?.code === 'ECONNRESET') return
      console.error('Unexpected authentication server error:', error instanceof Error ? error.name : 'Unknown error')
      if (res.headersSent) {
        res.destroy()
        return
      }
      respond(res, 500, { code: 'INTERNAL_ERROR', message: 'Erro interno. Tente novamente.' })
    }
  })
  // Fail closed on stalled or oversized HTTP sessions before they occupy resources.
  // No response body or credential is logged when these limits trigger.
  server.headersTimeout = 15_000
  server.requestTimeout = 30_000
  server.timeout = 30_000
  server.keepAliveTimeout = 5_000
  server.maxHeadersCount = 64
  server.maxRequestsPerSocket = 1_000
  server.on('close', () => {
    clearInterval(maintenanceTimer)
    clearInterval(billingTimer)
    if (outboxTimer) clearInterval(outboxTimer)
  })
  return server
}
