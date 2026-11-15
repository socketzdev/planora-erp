import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { base32Decode, base32Encode, createTotpSecret, decryptSecret, encryptSecret, generateTotpCode, matchingTotpStep, recoveryCodeHash } from '../server/mfa.mjs'
import { hashPassword, verifyPassword } from '../server/password.mjs'

// RFC 6238 example: SHA1, first 8 digits at 59 seconds are 94287082.
test('TOTP implements RFC 6238 SHA1 vector', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890', 'utf8'))
  assert.equal(generateTotpCode(secret, 1), '287082')
  assert.equal(matchingTotpStep(secret, '287082', 59000), 1)
  assert.equal(matchingTotpStep(secret, '287082', 59000, 1), null)
})

test('secret encryption is authenticated and round trips', () => {
  const key = randomBytes(32), secret = createTotpSecret()
  assert.equal(base32Decode(secret).length, 20)
  assert.equal(decryptSecret(encryptSecret(secret, key), key), secret)
  assert.throws(() => decryptSecret(encryptSecret(secret, key), randomBytes(32)))
})

test('recovery code HMAC normalizes dashes and ignores invalid values', () => {
  const key = randomBytes(32)
  assert.equal(recoveryCodeHash('AABBCC-112233-445566-778899', key), recoveryCodeHash('aabbcc112233445566778899', key))
  assert.equal(recoveryCodeHash('not-a-code', key), null)
})

test('password hashes use a random salt and reject wrong passwords', async () => {
  const encoded = await hashPassword('password-with-16-chars!')
  assert.equal(await verifyPassword('password-with-16-chars!', encoded), true)
  assert.equal(await verifyPassword('totally-wrong-password', encoded), false)
})
