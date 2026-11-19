import { test, expect, request as api } from "@playwright/test"
import { randomUUID } from "node:crypto"

const baseURL = "http://127.0.0.1:5173"
const headers = { Origin: baseURL }
const originalPassword = "Session-Strong-Password-2026!"
const changedPassword = "Second-Strong-Password-2026!"

test("two device sessions are invalidated on password change and global logout", async ({ request }) => {
  const admin = await request.post("/api/auth/login", { headers, data: {
    email: "playwright-admin@example.test", password: "playwright-admin-password-123!",
  } })
  expect(admin.status()).toBe(200)
  const newCompany = await request.post("/api/admin/companies", {
    headers, data: { name: "Sessions " + randomUUID().slice(0, 8), idempotencyKey: randomUUID() },
  })
  expect(newCompany.status()).toBe(201)
  const companyId = (await newCompany.json()).company.id
  const email = "session-" + randomUUID() + "@example.test"
  const invite = await request.post("/api/admin/companies/" + companyId + "/team", {
    headers, data: { email, role: "owner" },
  })
  expect(invite.status()).toBe(201)
  const token = (await invite.json()).invitation.token
  const deviceA = await api.newContext({ baseURL })
  const deviceB = await api.newContext({ baseURL })
  try {
    expect((await deviceA.post("/api/team/invitations/accept", {
      headers, data: { token, password: originalPassword },
    })).status()).toBe(201)
    for (const device of [deviceA, deviceB]) {
      expect((await device.post("/api/auth/login", {
        headers, data: { email, password: originalPassword },
      })).status()).toBe(200)
      expect((await device.get("/api/auth/me")).status()).toBe(200)
    }
    const changed = await deviceA.post("/api/auth/change-password", {
      headers, data: { password: originalPassword, newPassword: changedPassword },
    })
    expect(changed.status()).toBe(204)
    expect((await deviceA.get("/api/auth/me")).status()).toBe(401)
    expect((await deviceB.get("/api/auth/me")).status()).toBe(401)
    expect((await deviceA.post("/api/auth/login", {
      headers, data: { email, password: originalPassword },
    })).status()).toBe(401)
    for (const device of [deviceA, deviceB]) {
      expect((await device.post("/api/auth/login", {
        headers, data: { email, password: changedPassword },
      })).status()).toBe(200)
    }
    expect((await deviceB.post("/api/auth/logout-all", {
      headers, data: { password: changedPassword },
    })).status()).toBe(204)
    expect((await deviceA.get("/api/auth/me")).status()).toBe(401)
    expect((await deviceB.get("/api/auth/me")).status()).toBe(401)
    expect((await deviceA.post("/api/auth/login", {
      headers, data: { email, password: changedPassword },
    })).status()).toBe(200)
  } finally { await Promise.all([deviceA.dispose(), deviceB.dispose()]) }
})
