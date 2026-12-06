import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isIP } from 'node:net'
import { loadEnvFile } from 'node:process'
import { DEFAULT_READINESS_MIN_FREE_BYTES } from './observability.mjs'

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
  // Minimum wait between a two-person MFA recovery request and its
  // approval (#67). Default 15 minutes; 0 disables the wait (tests only).
  const mfaRecoveryMinWaitMs = env.MFA_RECOVERY_MIN_WAIT_MS === undefined || env.MFA_RECOVERY_MIN_WAIT_MS === ''
    ? 15 * 60 * 1000 : Number(env.MFA_RECOVERY_MIN_WAIT_MS)
  if (!Number.isSafeInteger(mfaRecoveryMinWaitMs) || mfaRecoveryMinWaitMs < 0 ||
      mfaRecoveryMinWaitMs > 24 * 60 * 60 * 1000) {
    throw new Error('MFA_RECOVERY_MIN_WAIT_MS must be an integer between 0 and 86400000')
  }
  // E2E suites drive hundreds of requests per minute through one shared
  // server/user, which the production API rate limits correctly reject.
  // The limiter may only be disabled in test mode; production and
  // development always enforce it.
  const apiRateLimitDisabled = env.API_RATE_LIMIT_DISABLED === '1'
  if (apiRateLimitDisabled && mode !== 'test') {
    throw new Error('API_RATE_LIMIT_DISABLED is only allowed when NODE_ENV=test')
  }
  if (mode === 'production' && !trustedProxyIp) {
    throw new Error('Configure AUTH_TRUSTED_PROXY_IP for client-aware rate limits behind the HTTPS proxy')
  }
  // Cloud API credentials are required together; never fall back to fake verification.
  const waToken = env.WHATSAPP_ACCESS_TOKEN ?? ''
  const waPhoneId = env.WHATSAPP_PHONE_NUMBER_ID ?? ''
  const waTemplate = env.WHATSAPP_AUTH_TEMPLATE ?? ''
  const waLanguage = env.WHATSAPP_TEMPLATE_LANGUAGE ?? 'pt_BR'
  const waVersion = env.WHATSAPP_API_VERSION ?? 'v27.0'
  const waEnabled = Boolean(waToken || waPhoneId || waTemplate)
  if (waEnabled && (!/^[^\s]{20,4096}$/.test(waToken) ||
      !/^[0-9]{5,32}$/.test(waPhoneId) ||
      !/^[a-z0-9_]{3,128}$/.test(waTemplate) ||
      !/^[a-z]{2}_[A-Z]{2}$/.test(waLanguage) ||
      !/^v[0-9]{1,2}\.[0-9]$/.test(waVersion))) {
    throw new Error('Incomplete/invalid WhatsApp Cloud API configuration')
  }
  // Encrypted backups live here; readiness reports the newest file's age.
  const backupDirectory = resolve(env.BACKUP_DIRECTORY ?? './backups')
  // Disk floor for /api/health/ready (default 500 MB). Override per host
  // when the data volume is legitimately smaller; 0 disables the check.
  let readinessMinFreeBytes = DEFAULT_READINESS_MIN_FREE_BYTES
  const rawMinFree = env.READINESS_MIN_FREE_BYTES
  if (rawMinFree !== undefined && rawMinFree !== '') {
    const parsed = Number(rawMinFree)
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new Error('READINESS_MIN_FREE_BYTES must be a non-negative integer (bytes)')
    }
    readinessMinFreeBytes = parsed
  }
  return {
    mode,
    origin,
    host,
    port,
    databasePath: resolve(env.AUTH_DATABASE_PATH ?? './data/planora-auth.sqlite'),
    encryptionKey: Buffer.from(encryptionKey, 'hex'),
    trustedProxyIp,
    mfaRecoveryMinWaitMs,
    apiRateLimitDisabled,
    backupDirectory,
    readinessMinFreeBytes,
    whatsapp: { enabled: waEnabled, accessToken: waToken, phoneNumberId: waPhoneId,
      templateName: waTemplate, language: waLanguage, version: waVersion },
  }
}
