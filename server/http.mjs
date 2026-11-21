const COOKIE_AGE = 7 * 24 * 60 * 60
const MAX_BODY_BYTES = 8192

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}

export function respond(res, status, body = null) {
  if (res.destroyed || res.headersSent) return
  res.statusCode = status
  if (body !== null) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(body))
  } else res.end()
}

function cookieName(config) { return config.mode === 'production' ? '__Host-planora_session' : 'planora_session' }
export function setSessionCookie(res, token, config) {
  const secure = config.mode === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `${cookieName(config)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${COOKIE_AGE}${secure}`)
}
export function clearSessionCookie(res, config) {
  const secure = config.mode === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', `${cookieName(config)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`)
}
export function getSessionCookie(req, config) {
  const cookieHeader = req.headers.cookie
  if (typeof cookieHeader !== 'string') return null
  for (const entry of cookieHeader.split(';')) {
    const [name, ...value] = entry.trim().split('=')
    if (name === cookieName(config)) return value.join('=')
  }
  return null
}

export async function readJson(req, maxBytes = MAX_BODY_BYTES) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(String(req.headers['content-type'] ?? ''))) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envie JSON no corpo da requisição.')
  }
  if (Number(req.headers['content-length'] ?? 0) > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Corpo de requisição muito grande.')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Corpo de requisição muito grande.')
    chunks.push(chunk)
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
    const parsed = JSON.parse(text)
    if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('not an object')
    return parsed
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'JSON inválido.')
  }
}

export function requireSameOrigin(req, config) {
  if (req.headers.origin !== config.origin) {
    throw new ApiError(403, 'ORIGIN_REJECTED', 'Origem não permitida.')
  }
}
