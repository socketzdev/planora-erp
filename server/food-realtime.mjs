// Food real-time (SSE): GET /api/tenants/:id/food/events.
//
// food_events is the source of truth. Each row's monotonic SQLite rowid is
// the SSE id, so reconnecting with Last-Event-ID (header or ?lastEventId=)
// replays exactly the missed events (up to 100; beyond that the client gets
// a replayTruncated frame and refetches the snapshot). Fresh connects get a
// food.sync frame with the current cursor.
//
// Limits: 20 streams per tenant, 200 per process — past the cap the connect
// is rejected with 429 TOO_MANY_STREAMS. A heartbeat comment goes out every
// 15 s; Node's 30 s socket timeout closes a stream that stays idle longer
// than that. Only the response 'close' ends a stream: the request 'close'
// fires as soon as a GET is received and must never be used to end one.
//
// The wake hub is in-memory and single-process: wakeFoodTenant is called by
// the Food router only AFTER a mutation commits. A second API process would
// need shared pub/sub; DB replay still works for reconnecting clients.
import { ApiError } from './http.mjs'
import { requireUser } from './http-session.mjs'
import { foodAccess } from './food-core.mjs'

export const FOOD_STREAMS_PER_TENANT = 20
export const FOOD_STREAMS_MAX = 200
export const FOOD_HEARTBEAT_MS = 15_000
export const FOOD_REPLAY_LIMIT = 100

const streamsByTenant = new Map()
let totalStreams = 0

export function foodStreamCount(companyId) {
  return streamsByTenant.get(companyId)?.size ?? 0
}
export function foodStreamTotal() { return totalStreams }

function eventRows(db, companyId, cursor, limit) {
  return db.prepare(
    'SELECT rowid AS cursor, id, event, entity_id AS entityId, details_json AS detailsJson, ' +
    'created_at AS createdAt FROM food_events WHERE company_id=? AND rowid>? ' +
    'ORDER BY rowid ASC LIMIT ?'
  ).all(companyId, cursor, limit)
}

function currentCursor(db, companyId) {
  return db.prepare('SELECT COALESCE(MAX(rowid),0) AS cursor FROM food_events WHERE company_id=?')
    .get(companyId).cursor
}

function writeFrame(stream, id, event, data) {
  if (stream.res.destroyed || stream.res.writableEnded) return false
  stream.res.write(`id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  return true
}

function writeEvent(stream, row) {
  stream.cursor = row.cursor
  return writeFrame(stream, row.cursor, 'food.event', {
    event: row.event, entityId: row.entityId,
    details: JSON.parse(row.detailsJson || '{}'),
    createdAt: row.createdAt, cursor: row.cursor,
  })
}

// Replay what this stream missed. Returns false when the stream is gone.
function replayMissed(stream, db) {
  const rows = eventRows(db, stream.companyId, stream.cursor, FOOD_REPLAY_LIMIT + 1)
  if (rows.length > FOOD_REPLAY_LIMIT) {
    for (const row of rows.slice(0, FOOD_REPLAY_LIMIT)) writeEvent(stream, row)
    stream.cursor = currentCursor(db, stream.companyId)
    writeFrame(stream, stream.cursor, 'replayTruncated', { cursor: stream.cursor })
    return true
  }
  for (const row of rows) writeEvent(stream, row)
  return true
}

function registerStream(stream) {
  let set = streamsByTenant.get(stream.companyId)
  if (!set) { set = new Set(); streamsByTenant.set(stream.companyId, set) }
  set.add(stream)
  totalStreams += 1
  const heartbeat = setInterval(() => {
    if (stream.res.destroyed || stream.res.writableEnded) return
    stream.res.write(': ping\n\n')
  }, FOOD_HEARTBEAT_MS)
  heartbeat.unref()
  stream.res.on('close', () => {
    clearInterval(heartbeat)
    set.delete(stream)
    if (set.size === 0) streamsByTenant.delete(stream.companyId)
    totalStreams -= 1
  })
}

// Push newly committed events to every live stream of this tenant. Called
// only after a mutation commits; a replayed (idempotent) mutation wakes
// streams that then find nothing new, which is harmless.
export function wakeFoodTenant(db, companyId) {
  const streams = streamsByTenant.get(companyId)
  if (!streams?.size) return 0
  let woken = 0
  for (const stream of [...streams]) {
    if (stream.res.destroyed || stream.res.writableEnded) continue
    const before = stream.cursor
    replayMissed(stream, db)
    if (stream.cursor !== before) woken += 1
  }
  return woken
}

export function handleFoodEventsStream({ req, res, db, config, companyId, requestUrl }) {
  const user = requireUser(db, req, config)
  const scope = foodAccess(db, user, companyId, ['owner', 'manager', 'waiter', 'cashier'])
  if (scope.error) throw new ApiError(scope.status ?? 400, scope.error, 'Acesso ao tempo real negado.')
  const raw = requestUrl.searchParams.get('lastEventId') ?? req.headers['last-event-id'] ?? null
  let cursor = 0
  let resume = false
  if (raw !== null) {
    if (!/^\d{1,19}$/.test(String(raw)) || !Number.isSafeInteger(Number(raw)))
      throw new ApiError(400, 'INVALID_FOOD_CURSOR', 'Informe um cursor de evento válido.')
    cursor = Number(raw)
    resume = true
  }
  if (totalStreams >= FOOD_STREAMS_MAX || foodStreamCount(companyId) >= FOOD_STREAMS_PER_TENANT)
    throw new ApiError(429, 'TOO_MANY_STREAMS', 'Muitos clientes em tempo real neste restaurante. Tente novamente em instantes.')
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  const stream = { companyId, cursor, res }
  registerStream(stream)
  const latest = currentCursor(db, companyId)
  if (!resume || cursor >= latest) {
    stream.cursor = latest
    writeFrame(stream, latest, 'food.sync', { cursor: latest })
  } else {
    replayMissed(stream, db)
    writeFrame(stream, stream.cursor, 'food.sync', { cursor: stream.cursor })
  }
}
