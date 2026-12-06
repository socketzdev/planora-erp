import { createHmac } from 'node:crypto'
import { deriveSubkey } from './mfa.mjs'
import { getSessionCookie } from './http.mjs'
import { requestIp, sessionUserId } from './store.mjs'

// Fixed-window API rate limiting (#66 follow-up), enforced before routing
// on every /api/* request except /api/health.
//
// One 60-second window per scope, per authenticated user (or per IP while
// unauthenticated). Login and other sensitive-action buckets in store.mjs
// are unchanged and stricter. Counters live in api_rate_limits and are
// pruned by pruneOldData.
//
// Deliberately a SINGLE atomic UPSERT statement with no explicit
// transaction: opening a transaction here would hold the write lock while
// handlers run and break the auth-races stale-MFA checks (a transaction
// opened before routing turned a 409 into a 400).
export const API_RATE_LIMIT_WINDOW_MS = 60 * 1000

export const API_RATE_LIMITS = {
  // Login/session/MFA endpoints. Anonymous callers get a lower budget.
  auth: { authenticated: 120, anonymous: 60 },
  // Food operations under /api/tenants/*.
  food: { authenticated: 300, anonymous: 60 },
  // Superadmin and platform administration.
  admin: { authenticated: 180, anonymous: 30 },
  // Tenant-scoped team/invitation routes.
  tenant: { authenticated: 180, anonymous: 30 },
  // Billing administration (manual ledger, no gateway yet).
  billing: { authenticated: 60, anonymous: 20 },
}

export function rateLimitScopeForPath(path) {
  if (path.startsWith('/api/auth/')) return 'auth'
  if (path.startsWith('/api/admin/billing')) return 'billing'
  if (path.startsWith('/api/admin/')) return 'admin'
  if (path.startsWith('/api/tenants/') || path === '/api/tenants') return 'food'
  if (path.startsWith('/api/team/')) return 'tenant'
  if (path.startsWith('/api/platform/')) return 'admin'
  return 'admin'
}

function rateLimitBucketHash(scope, subject, config) {
  return createHmac('sha256', deriveSubkey(config.encryptionKey, 'api-rate-limit'))
    .update(`api:${scope}:${subject}`).digest('hex')
}

// Returns { limited, scope, limit, count, retryAfterSeconds }.
// Never throws for a missing/expired session: that is the anonymous case.
export function checkApiRateLimit(db, req, config, now = Date.now()) {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  const scope = rateLimitScopeForPath(path)
  const policy = API_RATE_LIMITS[scope]
  const userId = sessionUserId(db, getSessionCookie(req, config), now)
  const subject = userId ? `user:${userId}` : `ip:${requestIp(req, config)}`
  const limit = userId ? policy.authenticated : policy.anonymous
  const windowStart = Math.floor(now / API_RATE_LIMIT_WINDOW_MS) * API_RATE_LIMIT_WINDOW_MS
  const bucketHash = rateLimitBucketHash(scope, subject, config)
  const row = db.prepare(`
    INSERT INTO api_rate_limits(bucket_hash, count, window_start) VALUES (?, 1, ?)
    ON CONFLICT(bucket_hash) DO UPDATE SET
      count = CASE WHEN api_rate_limits.window_start < excluded.window_start THEN 1 ELSE api_rate_limits.count + 1 END,
      window_start = MAX(api_rate_limits.window_start, excluded.window_start)
    RETURNING count
  `).get(bucketHash, windowStart)
  const count = row?.count ?? 1
  return { limited: count > limit, scope, limit, count, retryAfterSeconds: 60 }
}
