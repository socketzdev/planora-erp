import { createServer } from 'node:http'
import { pruneOldData } from './store.mjs'
import { whatsappEnabled, dispatchWhatsappOutbox } from './whatsapp.mjs'
import { expireSubscriptions } from './subscriptions.mjs'
import { queueRecoveryNotices } from './billing-recovery.mjs'
import { ApiError, respond } from './http.mjs'
import { checkApiRateLimit } from './rate-limit.mjs'
import { checkReadiness, createLogger, createMetrics, normalizeRoute } from './observability.mjs'
import { handleNotificationRoutes } from './routes/notifications.mjs'
import { handleTenantInvitationRoutes } from './routes/tenant-invitations.mjs'
import { handlePlatformTeamRoutes } from './routes/platform-team.mjs'
import { handleTenantRoutes } from './routes/tenants.mjs'
import { handlePrivacyRoutes, handleFoodPrivacyRoutes } from './routes/privacy.mjs'
import { handleFoodRoutes } from './routes/food.mjs'
import { handleBillingRoutes } from './routes/billing.mjs'
import { handleCompanyRoutes } from './routes/companies.mjs'
import { handleAuthRoutes } from './routes/auth.mjs'
import { handleMfaRecoveryRoutes } from './routes/mfa-recovery.mjs'

export function createApiServer({ config, db, observability = {} }) {
  // Tests may inject a capturing logger/metrics instance; production uses
  // the stdout JSON logger and a fresh in-memory metrics collector.
  const logger = observability.logger ?? createLogger()
  const metrics = observability.metrics ?? createMetrics()
  logger.info('api_server_created', { mode: config.mode })
  const maintenanceTimer = setInterval(() => {
    try { pruneOldData(db) }
    catch { logger.error('data_retention_cleanup_failed', {}) }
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
      // One JSON request line per response: method, normalized route,
      // status and latency only — never IP, body, cookie or token.
      const requestStarted = process.hrtime.bigint()
      res.on('finish', () => {
        const latencyMs = Number(process.hrtime.bigint() - requestStarted) / 1e6
        const route = normalizeRoute(path)
        metrics.record(route, res.statusCode, latencyMs)
        logger.request({ method: req.method, route, status: res.statusCode,
          latencyMs: Math.round(latencyMs * 1000) / 1000 })
      })
      if (path === '/api/health' && req.method === 'GET') {
        db.prepare('SELECT 1').get()
        respond(res, 200, { ok: true })
        return
      }
      if (path === '/api/health/ready' && req.method === 'GET') {
        const readiness = checkReadiness(db, config)
        respond(res, readiness.ready ? 200 : 503, readiness)
        return
      }
      // Metrics are aggregated in memory per normalized route. The Caddy
      // template only proxies this endpoint from loopback; never expose
      // the API port directly.
      if (path === '/api/metrics' && req.method === 'GET') {
        respond(res, 200, metrics.snapshot())
        return
      }
      // Fixed-window API rate limit, enforced before routing on every
      // other /api/* request. Single atomic statement, no transaction (see
      // rate-limit.mjs). Health/readiness/metrics above are exempt so
      // monitoring never 429s.
      if (path.startsWith('/api/') && !config.apiRateLimitDisabled) {
        const limit = checkApiRateLimit(db, req, config)
        if (limit.limited) {
          res.setHeader('Retry-After', String(limit.retryAfterSeconds))
          respond(res, 429, { code: 'TRY_LATER', message: 'Muitas solicitações. Tente novamente em um minuto.' })
          return
        }
      }
      const context = { req, res, config, db, path, requestUrl }
      const lowerPath = path.toLowerCase()
      if (lowerPath.startsWith('/api/admin/notifications') && await handleNotificationRoutes(context)) return
      if (lowerPath.startsWith('/api/admin/mfa-recovery') && await handleMfaRecoveryRoutes(context)) return
      if (lowerPath.startsWith('/api/team/invitations/') && await handleTenantInvitationRoutes(context)) return
      if ((lowerPath.startsWith('/api/platform/invitations/') || lowerPath.startsWith('/api/admin/team')) &&
          await handlePlatformTeamRoutes(context)) return
      if (lowerPath.startsWith('/api/tenants/') && await handleFoodPrivacyRoutes(context)) return
      if (lowerPath.startsWith('/api/tenants/') && await handleFoodRoutes(context)) return
      if ((lowerPath.startsWith('/api/tenants') || lowerPath.startsWith('/api/admin/companies/')) &&
          await handleTenantRoutes(context)) return
      if (path.startsWith('/api/admin/billing') && await handleBillingRoutes(context)) return
      if ((lowerPath.startsWith('/api/admin/companies') || path === '/api/admin/overview') &&
          await handleCompanyRoutes(context)) return
      if (path.startsWith('/api/auth/privacy/') && await handlePrivacyRoutes(context)) return
      if (path.startsWith('/api/auth/')) {
        await handleAuthRoutes(context)
        return
      }
      respond(res, 404, { code: 'NOT_FOUND' })
    } catch (error) {
      if (error instanceof ApiError) { respond(res, error.status, { code: error.code, message: error.message }); return }
      if (error?.code === 'ABORT_ERR' || error?.code === 'ECONNRESET') return
      logger.error('unexpected_server_error', { error: error instanceof Error ? error.name : 'Unknown error' })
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
