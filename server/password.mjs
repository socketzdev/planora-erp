import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const OPTIONS = Object.freeze({ N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 })
const DERIVED_LENGTH = 64

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('A senha deve conter entre 12 e 128 caracteres.')
  }
}

export async function hashPassword(password) {
  validatePassword(password)
  const salt = randomBytes(16)
  const hash = await scrypt(password, salt, DERIVED_LENGTH, OPTIONS)
  return `scrypt$v1$${salt.toString('hex')}$${hash.toString('hex')}`
}

export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 1024) return false
  const parts = typeof encoded === 'string' ? encoded.split('$') : []
  if (parts.length !== 4 || parts[0] !== 'scrypt' || parts[1] !== 'v1' || !/^[a-f0-9]{32}$/i.test(parts[2]) || !/^[a-f0-9]{128}$/i.test(parts[3])) return false
  const actual = await scrypt(password, Buffer.from(parts[2], 'hex'), DERIVED_LENGTH, OPTIONS)
  const expected = Buffer.from(parts[3], 'hex')
  return timingSafeEqual(actual, expected)
}

// Limit memory-heavy password verification to two concurrent requests per process.
let activeVerifications = 0
export async function withPasswordSlot(task) {
  if (activeVerifications >= 2) return { busy: true }
  activeVerifications++
  try { return { busy: false, value: await task() } }
  finally { activeVerifications-- }
}
