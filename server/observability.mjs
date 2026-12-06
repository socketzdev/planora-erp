// Structured, dependency-free observability for the Planora API.
// - JSON log lines on stdout (journald in production) with secret redaction
//   by field name. Request lines never carry IP, body, cookie or token.
// - In-memory per-route latency/error metrics from fixed buckets.
// - Real readiness checks (database, disk, WAL, backup freshness).
import { readdirSync, statSync, statfsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const DEFAULT_READINESS_MIN_FREE_BYTES = 500 * 1024 * 1024
export const MAX_WAL_BYTES = 256 * 1024 * 1024
// A daily 03:00 backup is stale once it is older than 36 h (one missed run
// plus a grace window). Staleness is advisory: it never makes readiness 503.
export const BACKUP_STALE_MS = 36 * 60 * 60 * 1000
export const MAX_ROUTES = 200
// Upper bounds (ms) of the latency histogram buckets; the last bucket is
// "slower than 10 s". Percentiles report the bucket upper bound, so they
// are conservative by construction.
export const LATENCY_BUCKETS_MS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]

// Field-name words that mark a value as secret. Matching is by whole word
// after splitting on non-alphanumerics, so `backup_status` stays visible
// while `backup_key` is redacted.
const SECRET_WORDS = new Set([
  'password', 'passwd', 'pwd', 'secret', 'token', 'key', 'apikey',
  'authorization', 'cookie', 'session', 'mfa', 'totp', 'recovery',
  'credential', 'auth', 'private',
])

function isSecretField(name) {
  return String(name).toLowerCase().split(/[^a-z0-9]+/).some(word => SECRET_WORDS.has(word))
}

export function redact(value, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(entry => redact(entry, depth + 1))
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return value
  const out = {}
  for (const [field, entry] of Object.entries(value)) {
    out[field] = isSecretField(field) ? '[redacted]' : redact(entry, depth + 1)
  }
  return out
}

export function createLogger(write = line => process.stdout.write(line + '\n')) {
  function log(level, event, fields = {}) {
    const entry = { ts: new Date().toISOString(), level, event, ...redact(fields) }
    try { write(JSON.stringify(entry)) } catch { /* Logging must never break a request. */ }
  }
  return {
    info: (event, fields) => log('info', event, fields),
    warn: (event, fields) => log('warn', event, fields),
    error: (event, fields) => log('error', event, fields),
    // Request lines carry only method, normalized route, status and
    // latency. Never IP, body, cookie, header or token.
    request: ({ method, route, status, latencyMs }) =>
      log('info', 'http_request', { method, route, status, latency_ms: latencyMs }),
  }
}

export const defaultLogger = createLogger()
export const logInfo = (event, fields) => defaultLogger.info(event, fields)
export const logWarn = (event, fields) => defaultLogger.warn(event, fields)
export const logError = (event, fields) => defaultLogger.error(event, fields)
export const logRequest = entry => defaultLogger.request(entry)

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

// Collapse UUIDs, long hex tokens and numeric ids to :id so per-route
// metrics stay low-cardinality. Static segments pass through unchanged.
export function normalizeRoute(path) {
  return String(path).split('/').map(segment => {
    if (!segment) return segment
    const collapsed = segment.replace(UUID_PATTERN, ':id')
    if (collapsed === ':id') return collapsed
    if (/^\d+$/.test(collapsed)) return ':id'
    if (/^[0-9a-f]{32,}$/i.test(collapsed)) return ':id'
    return collapsed
  }).join('/')
}

function bucketIndex(latencyMs) {
  const index = LATENCY_BUCKETS_MS.findIndex(bound => latencyMs <= bound)
  return index === -1 ? LATENCY_BUCKETS_MS.length : index
}

export function createMetrics({ maxRoutes = MAX_ROUTES } = {}) {
  const routes = new Map()
  function record(route, status, latencyMs) {
    const key = routes.has(route) ? route : (routes.size < maxRoutes ? route : '__other__')
    let entry = routes.get(key)
    if (!entry) {
      entry = { count: 0, errors4xx: 0, errors5xx: 0, sum: 0, max: 0,
        buckets: new Array(LATENCY_BUCKETS_MS.length + 1).fill(0) }
      routes.set(key, entry)
    }
    const latency = Math.max(0, Number(latencyMs) || 0)
    entry.count += 1
    entry.sum += latency
    if (latency > entry.max) entry.max = latency
    if (status >= 400 && status < 500) entry.errors4xx += 1
    if (status >= 500) entry.errors5xx += 1
    entry.buckets[bucketIndex(latency)] += 1
  }
  function percentile(entry, quantile) {
    if (entry.count === 0) return 0
    const target = Math.ceil(quantile * entry.count)
    let seen = 0
    for (let i = 0; i < entry.buckets.length; i++) {
      seen += entry.buckets[i]
      if (seen >= target) {
        return i < LATENCY_BUCKETS_MS.length ? LATENCY_BUCKETS_MS[i] : entry.max
      }
    }
    return entry.max
  }
  function round(value) { return Math.round(value * 1000) / 1000 }
  function snapshot() {
    const out = {}
    let total = 0
    for (const [route, entry] of routes) {
      total += entry.count
      out[route] = {
        count: entry.count,
        errors_4xx: entry.errors4xx,
        errors_5xx: entry.errors5xx,
        mean_ms: round(entry.sum / entry.count),
        p50_ms: percentile(entry, 0.5),
        p95_ms: percentile(entry, 0.95),
        max_ms: round(entry.max),
      }
    }
    return { routes: out, total_requests: total, routes_tracked: routes.size }
  }
  return { record, snapshot }
}

function newestBackup(backupDirectory) {
  let entries
  try { entries = readdirSync(backupDirectory, { withFileTypes: true }) } catch { return null }
  let newest = null
  for (const entry of entries) {
    if (!entry.isFile() || !/^planora-.*\.encrypted$/.test(entry.name)) continue
    const path = join(backupDirectory, entry.name)
    const mtimeMs = statSync(path).mtimeMs
    if (!newest || mtimeMs > newest.mtimeMs) newest = { name: entry.name, path, mtimeMs }
  }
  return newest
}

// Real readiness: the database must answer and pass integrity + FK checks,
// the disk must have room, and the WAL must not have grown unbounded.
// Backup freshness is reported but advisory: a missing or stale backup
// never turns readiness into 503 (it is surfaced for alerting instead).
export function checkReadiness(db, config = {}) {
  const checks = {
    database: { ok: false },
    disk: { ok: false, free_bytes: null, min_free_bytes: null },
    wal: { ok: true, bytes: 0, checked: false },
    backup: { status: 'unknown', age_ms: null, newest: null },
  }
  let ready = true
  try {
    db.prepare('SELECT 1').get()
    const integrity = db.prepare('PRAGMA quick_check').get()
    const violations = db.prepare('PRAGMA foreign_key_check').all()
    const integrityOk = Object.values(integrity)[0] === 'ok'
    checks.database = { ok: integrityOk && violations.length === 0,
      integrity: integrityOk ? 'ok' : 'failed', foreign_key_violations: violations.length }
  } catch { checks.database = { ok: false, integrity: 'failed', foreign_key_violations: null } }
  if (!checks.database.ok) ready = false

  const databasePath = config.databasePath
  const diskDir = databasePath && databasePath !== ':memory:'
    ? dirname(resolve(databasePath))
    : resolve(config.backupDirectory ?? './backups')
  const minFree = config.readinessMinFreeBytes ?? DEFAULT_READINESS_MIN_FREE_BYTES
  checks.disk.min_free_bytes = minFree
  try {
    const free = statfsSync(diskDir).bfree * statfsSync(diskDir).bsize
    checks.disk.free_bytes = free
    checks.disk.ok = free >= minFree
  } catch { checks.disk.ok = false }
  if (!checks.disk.ok) ready = false

  if (databasePath && databasePath !== ':memory:') {
    try {
      const walBytes = statSync(resolve(databasePath) + '-wal').size
      checks.wal = { ok: walBytes <= MAX_WAL_BYTES, bytes: walBytes, checked: true }
    } catch (error) {
      if (error?.code === 'ENOENT') checks.wal = { ok: true, bytes: 0, checked: true }
      else checks.wal = { ok: false, bytes: null, checked: true }
    }
    if (!checks.wal.ok) ready = false
  }

  const backupDirectory = resolve(config.backupDirectory ?? './backups')
  const newest = newestBackup(backupDirectory)
  if (!newest) {
    checks.backup = { status: 'missing', age_ms: null, newest: null }
  } else {
    const ageMs = Date.now() - newest.mtimeMs
    checks.backup = { status: ageMs > BACKUP_STALE_MS ? 'stale' : 'ok',
      age_ms: Math.round(ageMs), newest: newest.name }
  }
  return { ready, checks }
}
