import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(bytes) {
  let output = '', bits = 0, current = 0
  for (const byte of bytes) {
    current = (current << 8) | byte
    bits += 8
    while (bits >= 5) { output += ALPHABET[(current >>> (bits - 5)) & 31]; bits -= 5 }
    current &= (1 << bits) - 1
  }
  if (bits) output += ALPHABET[(current << (5 - bits)) & 31]
  return output
}

export function base32Decode(input) {
  let bits = 0, current = 0
  const bytes = []
  for (const char of input.replace(/=+$/, '').toUpperCase()) {
    const index = ALPHABET.indexOf(char)
    if (index < 0) throw new Error('Invalid base32 secret')
    current = (current << 5) | index
    bits += 5
    if (bits >= 8) { bytes.push((current >>> (bits - 8)) & 255); bits -= 8; current &= (1 << bits) - 1 }
  }
  return Buffer.from(bytes)
}

export function createTotpSecret() { return base32Encode(randomBytes(20)) }

export function generateTotpCode(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1] & 15
  const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return String(number).padStart(6, '0')
}

export function matchingTotpStep(secret, code, nowMs = Date.now(), lastStep = -1) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null
  const step = Math.floor(nowMs / 30000)
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate < 0 || candidate <= lastStep) continue
    const expected = generateTotpCode(secret, candidate)
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return candidate
  }
  return null
}

export function encryptSecret(secret, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), ciphertext.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.')
}

export function decryptSecret(value, key) {
  const parts = value?.split('.')
  if (!parts || parts.length !== 4 || parts[0] !== 'v1') throw new Error('Invalid stored MFA secret')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'))
  decipher.setAuthTag(Buffer.from(parts[3], 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(parts[2], 'base64url')), decipher.final()]).toString('utf8')
}

export function recoveryCodeHash(code, key) {
  const normalized = typeof code === 'string' ? code.replace(/[\s-]/g, '').toUpperCase() : ''
  if (!/^[A-F0-9]{24}$/.test(normalized)) return null
  return createHmac('sha256', key).update(`recovery:${normalized}`).digest('hex')
}

export function createRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const hex = randomBytes(12).toString('hex').toUpperCase()
    return `${hex.slice(0, 6)}-${hex.slice(6, 12)}-${hex.slice(12, 18)}-${hex.slice(18)}`
  })
}

export function totpUrl(email, secret) {
  return `otpauth://totp/${encodeURIComponent(`Planora:${email}`)}?secret=${secret}&issuer=Planora&algorithm=SHA1&digits=6&period=30`
}
