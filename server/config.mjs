import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isIP } from 'node:net'
import { loadEnvFile } from 'node:process'

export function loadLocalEnv() {
  if (existsSync('.env')) loadEnvFile('.env')
}

export function readConfig(env = process.env) {
  const mode = env.NODE_ENV ?? 'development'
  if (!['development', 'test', 'production'].includes(mode)) {
    throw new Error('NODE_ENV must be development, test or production')
  }
  const origin = env.APP_ORIGIN ?? 'http://localhost:5173'
  const url = new URL(origin)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('APP_ORIGIN must be a valid origin without path or trailing slash')
  }
  if (mode === 'production' && url.protocol !== 'https:') {
    throw new Error('Production APP_ORIGIN must use HTTPS')
  }
  const port = Number(env.AUTH_PORT ?? 8787)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('AUTH_PORT must be between 1 and 65535')
  }
  const encryptionKey = env.MFA_ENCRYPTION_KEY
  if (typeof encryptionKey !== 'string' || !/^[a-f0-9]{64}$/i.test(encryptionKey)) {
    throw new Error('MFA_ENCRYPTION_KEY must contain 64 hexadecimal characters. Run: npm run auth:setup')
  }
  const host = env.AUTH_HOST ?? '127.0.0.1'
  // Current deployment architecture expects a same-host HTTPS reverse proxy.
  // Never expose the authentication API directly to the public network.
  if (mode === 'production' && host !== '127.0.0.1' && host !== '::1') {
    throw new Error('Production AUTH_HOST must be loopback (127.0.0.1 or ::1)')
  }
  const trustedProxyIp = env.AUTH_TRUSTED_PROXY_IP ?? ''
  if (trustedProxyIp && !isIP(trustedProxyIp)) throw new Error('AUTH_TRUSTED_PROXY_IP must be an IP address')
  if (mode === 'production' && !trustedProxyIp) {
    throw new Error('Configure AUTH_TRUSTED_PROXY_IP for client-aware rate limits behind the HTTPS proxy')
  }
  return {
    mode,
    origin,
    host,
    port,
    databasePath: resolve(env.AUTH_DATABASE_PATH ?? './data/planora-auth.sqlite'),
    encryptionKey: Buffer.from(encryptionKey, 'hex'),
    trustedProxyIp,
  }
}
