import { test, expect, request as contexts, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"

const root = "http://127.0.0.1:5173"
const headers = { Origin: root }
const password = "Team-Test-Strong-Password-2026!"

async function setup(request: APIRequestContext) {
  const login = await request.post("/api/auth/login", { headers, data: {
    email: "playwright-admin@example.test", password: "playwright-admin-password-123!",
  } })
  expect(login.status()).toBe(200)
  const response = await request.post("/api/admin/companies", {
    headers, data: { name: "Permissions " + randomUUID().slice(0, 8), idempotencyKey: randomUUID() },
  })
  expect(response.status()).toBe(201)
  return (await response.json()).company.id as string
}

async function join(request: APIRequestContext, companyId: string, role: string) {
  const email = "test-" + randomUUID() + "@example.test"
  const issued = await request.post("/api/admin/companies/" + companyId + "/team", {
    headers, data: { email, role },
  })
  expect(issued.status()).toBe(201)
  const token = (await issued.json()).invitation.token
  const user = await contexts.newContext({ baseURL: root })
  const accepted = await user.post("/api/team/invitations/accept", {
    headers, data: { token, password },
  })
  expect(accepted.status()).toBe(201)
  const login = await user.post("/api/auth/login", { headers, data: { email, password } })
  expect(login.status()).toBe(200)
  return { user, email }
}

test("two companies keep owners and operations isolated", async ({ request }) => {
  const one = await setup(request)
  const two = await setup(request)
  const owner1 = await join(request, one, "owner")
  const owner2 = await join(request, two, "owner")
  try {
    expect((await owner1.user.get("/api/tenants/" + one + "/workspace")).status()).toBe(200)
    expect((await owner1.user.get("/api/tenants/" + two + "/workspace")).status()).toBe(404)
    expect((await owner2.user.get("/api/tenants/" + two + "/workspace")).status()).toBe(200)
    expect((await owner2.user.get("/api/tenants/" + one + "/workspace")).status()).toBe(404)
    expect((await owner1.user.get("/api/admin/companies")).status()).toBe(403)
    expect((await owner2.user.get("/api/admin/overview")).status()).toBe(403)
    const own = await owner1.user.get("/api/tenants")
    expect((await own.json()).companies.map((c: {id: string}) => c.id)).toEqual([one])
    const setting = await owner1.user.patch("/api/tenants/" + one + "/settings", {
      headers, data: { timezone: "Europe/London" },
    })
    expect(setting.status()).toBe(200)
    expect((await (await owner2.user.get("/api/tenants/" + two + "/settings")).json()).settings.timezone)
      .toBe("America/Sao_Paulo")
    const blocked = await request.patch("/api/admin/companies/" + one, {
      headers, data: { status: "inactive" },
    })
    expect(blocked.status()).toBe(200)
    expect((await owner1.user.get("/api/tenants/" + one + "/workspace")).status()).toBe(404)
    expect((await owner2.user.get("/api/tenants/" + two + "/workspace")).status()).toBe(200)
    expect((await request.patch("/api/admin/companies/" + one, {
      headers, data: { status: "active" },
    })).status()).toBe(200)
    expect((await owner1.user.get("/api/tenants/" + one + "/workspace")).status()).toBe(200)
  } finally {
    await Promise.all([owner1.user.dispose(), owner2.user.dispose()])
  }
})

test("last owner is protected, manager cannot appoint another owner and viewer cannot mutate settings", async ({ request }) => {
  const id = await setup(request)
  const owner = await join(request, id, "owner")
  const manager = await join(request, id, "manager")
  const waiter = await join(request, id, "waiter")
  try {
    const team = await (await request.get("/api/admin/companies/" + id + "/team")).json()
    const ownerId = team.members.find((m: {email: string}) => m.email === owner.email).userId
    const waiterId = team.members.find((m: {email: string}) => m.email === waiter.email).userId
    const lastOwner = await request.delete("/api/admin/companies/" + id + "/team/members/" + ownerId, { headers })
    expect(lastOwner.status()).toBe(409)
    expect((await lastOwner.json()).code).toBe("LAST_OWNER")
    expect((await manager.user.post("/api/tenants/" + id + "/team", { headers,
      data: { email: "forbidden-" + randomUUID() + "@example.test", role: "owner" },
    })).status()).toBe(400)
    expect((await owner.user.patch("/api/tenants/" + id + "/team/members/" + waiterId, {
      headers, data: { role: "viewer" },
    })).status()).toBe(200)
    expect((await waiter.user.patch("/api/tenants/" + id + "/settings", {
      headers, data: { timezone: "Europe/London" },
    })).status()).toBe(403)
    expect((await manager.user.patch("/api/tenants/" + id + "/settings", {
      headers, data: { timezone: "Europe/London" },
    })).status()).toBe(200)
  } finally {
    await Promise.all([owner.user.dispose(), manager.user.dispose(), waiter.user.dispose()])
  }
})
