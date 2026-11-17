import { test, expect, request as contexts } from "@playwright/test"
import { randomUUID, createHmac } from "node:crypto"

const root = "http://127.0.0.1:5173"
const headers = { Origin: root }
const password = "Mfa-Cycle-Test-Strong-Password-2026!"

function codeFor(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  const bytes: number[] = []
  let bits = 0, acc = 0
  for (const letter of secret.replace(/=+$/, "")) {
    const v = alphabet.indexOf(letter)
    if (v < 0) throw Error("Invalid Base32")
    acc = (acc << 5) | v; bits += 5
    if (bits >= 8) { bytes.push((acc >> (bits - 8)) & 255); bits -= 8; acc &= (1 << bits) - 1 }
  }
  const step = Buffer.alloc(8)
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac("sha1", Buffer.from(bytes)).update(step).digest()
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(6, "0")
}

test("full MFA recovery lifecycle on an isolated newly invited user", async ({ request }) => {
  const admin = await request.post("/api/auth/login", {
    headers, data: { email: "playwright-admin@example.test", password: "playwright-admin-password-123!" },
  })
  expect(admin.status()).toBe(200)
  const created = await request.post("/api/admin/companies", {
    headers, data: { name: "MFA Test " + randomUUID().slice(0, 8), idempotencyKey: randomUUID() },
  })
  expect(created.status()).toBe(201)
  const companyId = (await created.json()).company.id
  const email = "mfa-" + randomUUID() + "@example.test"
  const invite = await request.post("/api/admin/companies/" + companyId + "/team", {
    headers, data: { email, role: "owner" },
  })
  expect(invite.status()).toBe(201)
  const token = (await invite.json()).invitation.token
  const account = await contexts.newContext({ baseURL: root })
  try {
    expect((await account.post("/api/team/invitations/accept", {
      headers, data: { token, password },
    })).status()).toBe(201)
    expect((await account.post("/api/auth/login", {
      headers, data: { email, password },
    })).status()).toBe(200)
    const started = await account.post("/api/auth/mfa/start", { headers, data: { password } })
    expect(started.status()).toBe(200)
    const secret = (await started.json()).secret as string
    const confirmed = await account.post("/api/auth/mfa/confirm", {
      headers, data: { code: codeFor(secret) },
    })
    expect(confirmed.status()).toBe(200)
    const oldCodes = (await confirmed.json()).recoveryCodes as string[]
    expect(oldCodes).toHaveLength(10)
    expect(new Set(oldCodes).size).toBe(10)
    expect((await (await account.get("/api/auth/mfa/status")).json()).mfaEnabled).toBe(true)
    const challenge = await account.post("/api/auth/login", { headers, data: { email, password } })
    expect(challenge.status()).toBe(401)
    expect((await challenge.json()).code).toBe("MFA_REQUIRED")
    expect((await account.post("/api/auth/login", {
      headers, data: { email, password, code: oldCodes[0] },
    })).status()).toBe(200)
    expect((await (await account.get("/api/auth/mfa/status")).json()).remainingRecoveryCodes).toBe(9)
    expect((await account.post("/api/auth/login", {
      headers, data: { email, password, code: oldCodes[0] },
    })).status()).toBe(401)
    const rotate = await account.post("/api/auth/mfa/recovery/rotate", {
      headers, data: { password, code: oldCodes[1] },
    })
    expect(rotate.status()).toBe(200)
    const newCodes = (await rotate.json()).recoveryCodes as string[]
    expect(newCodes).toHaveLength(10)
    expect(newCodes[0]).not.toBe(oldCodes[0])
    const disable = await account.post("/api/auth/mfa/disable", {
      headers, data: { password, code: newCodes[0] },
    })
    expect(disable.status()).toBe(200)
    const inactive = await (await account.get("/api/auth/mfa/status")).json()
    expect(inactive.mfaEnabled).toBe(false)
    expect(inactive.remainingRecoveryCodes).toBe(0)
    expect((await account.post("/api/auth/login", {
      headers, data: { email, password },
    })).status()).toBe(200)
  } finally { await account.dispose() }
})
