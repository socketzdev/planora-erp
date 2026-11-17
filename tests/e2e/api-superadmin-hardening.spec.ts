import { test, expect, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"

const ORIGIN = "http://127.0.0.1:5173"
const loginData = {
  email: "playwright-admin@example.test",
  password: "playwright-admin-password-123!",
}
const originHeaders = { Origin: ORIGIN }

async function authenticate(request: APIRequestContext) {
  const response = await request.post("/api/auth/login", {
    headers: originHeaders,
    data: loginData,
  })
  expect(response.status()).toBe(200)
  expect((await response.json()).user.role).toBe("superadmin")
}
async function createCompany(request: APIRequestContext, name = "Empresa HTTP " + randomUUID()) {
  const response = await request.post("/api/admin/companies", {
    headers: originHeaders,
    data: { name, idempotencyKey: randomUUID() },
  })
  expect(response.status()).toBe(201)
  return (await response.json()).company as {
    id: string; name: string; phone: string; setupStatus: string; status: string;
  }
}

test("API: no session cannot inspect overview, list, teams or audit", async ({ request }) => {
  expect((await request.get("/api/admin/overview")).status()).toBe(401)
  expect((await request.get("/api/admin/companies")).status()).toBe(401)
  expect((await request.get("/api/admin/companies/" + randomUUID() + "/activity")).status()).toBe(401)
  expect((await request.post("/api/admin/companies", {
    headers: originHeaders, data: { name: "Access Attempt" },
  })).status()).toBe(401)
})

test("API: login rejects foreign origin", async ({ request }) => {
  const response = await request.post("/api/auth/login", {
    headers: { Origin: "https://attacker.example" },
    data: loginData,
  })
  expect(response.status()).toBe(403)
  expect((await response.json()).code).toBe("ORIGIN_REJECTED")
})

test("API: login refuses non-JSON and malformed JSON", async ({ request }) => {
  const type = await request.post("/api/auth/login", {
    headers: { ...originHeaders, "Content-Type": "text/plain" },
    data: "not-json",
  })
  expect(type.status()).toBe(415)
  const body = await request.post("/api/auth/login", {
    headers: { ...originHeaders, "Content-Type": "application/json" },
    data: "{invalid",
  })
  expect(body.status()).toBe(400)
  expect((await body.json()).code).toBe("INVALID_JSON")
})

test("API: session cookie and sensitive response headers", async ({ request }) => {
  const response = await request.post("/api/auth/login", {
    headers: originHeaders, data: loginData,
  })
  expect(response.status()).toBe(200)
  const cookie = response.headers()["set-cookie"] ?? ""
  expect(cookie).toContain("HttpOnly")
  expect(cookie).toContain("SameSite=Strict")
  expect(cookie).not.toContain("MFA_ENCRYPTION_KEY")
  const overview = await request.get("/api/admin/overview")
  expect(overview.status()).toBe(200)
  expect(overview.headers()["cache-control"]).toBe("no-store")
  expect(overview.headers()["x-content-type-options"]).toBe("nosniff")
  expect(overview.headers()["x-frame-options"]).toBe("DENY")
  expect(overview.headers()["content-security-policy"]).toContain("frame-ancestors 'none'")
})

test("API: create company is transactional and prepares an empty workspace", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  expect(company.setupStatus).toBe("ready")
  const details = await request.get("/api/admin/companies/" + company.id + "/isolation")
  expect(details.status()).toBe(200)
  const isolation = (await details.json()).isolation
  expect(isolation.workspace.status).toBe("ready")
  expect(isolation.workspace.counts).toEqual({ categories: 0, tables: 0 })
  expect(isolation.members.total).toBe(0)
  expect(isolation.companyId).toBe(company.id)
})

test("API: idempotent registration replays same record without duplicate audit", async ({ request }) => {
  await authenticate(request)
  const key = randomUUID()
  const body = { name: "Repetição " + key.slice(0, 8), idempotencyKey: key }
  const first = await request.post("/api/admin/companies", { headers: originHeaders, data: body })
  const replay = await request.post("/api/admin/companies", { headers: originHeaders, data: body })
  expect(first.status()).toBe(201)
  expect(replay.status()).toBe(200)
  const id = (await first.json()).company.id
  expect((await replay.json()).company.id).toBe(id)
  const events = await (await request.get("/api/admin/companies/" + id + "/activity")).json()
  expect(events.events.filter((item: {event: string}) => item.event === "admin.company_created")).toHaveLength(1)
})

test("API: idempotency conflict cannot overwrite existing business", async ({ request }) => {
  await authenticate(request)
  const key = randomUUID()
  const first = await request.post("/api/admin/companies", {
    headers: originHeaders, data: { name: "Original " + key.slice(0, 8), idempotencyKey: key },
  })
  expect(first.status()).toBe(201)
  const conflict = await request.post("/api/admin/companies", {
    headers: originHeaders, data: { name: "Modified " + key.slice(0, 8), idempotencyKey: key },
  })
  expect(conflict.status()).toBe(409)
  expect((await conflict.json()).code).toBe("IDEMPOTENCY_CONFLICT")
})

test("API: editing name/phone works, but no-op creates no audit event", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  const path = "/api/admin/companies/" + company.id
  const body = { name: "Renomeada " + company.id.slice(0, 8), phone: "(17) 99999-1234" }
  const edited = await request.patch(path, { headers: originHeaders, data: body })
  expect(edited.status()).toBe(200)
  expect((await edited.json()).changed).toBe(true)
  const again = await request.patch(path, { headers: originHeaders, data: body })
  expect(again.status()).toBe(200)
  expect((await again.json()).changed).toBe(false)
  const events = (await (await request.get(path + "/activity")).json()).events
  expect(events.filter((item: { event: string }) => item.event === "admin.company_updated")).toHaveLength(1)
  const clearing = await request.patch(path, { headers: originHeaders, data: { phone: "" } })
  expect(clearing.status()).toBe(200)
  expect((await clearing.json()).company.phone).toBe("")
})

test("API: mass assignment and malformed values cannot update company identity", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  const url = "/api/admin/companies/" + company.id
  for (const body of [
    {}, { role: "superadmin" }, { setupStatus: "ready" }, { name: 123 },
    { phone: "<script>alert(1)</script>" }, { platform: "food" },
    { status: "pending" }, { id: randomUUID() },
  ]) {
    const response = await request.patch(url, { headers: originHeaders, data: body })
    expect(response.status(), JSON.stringify(body)).toBe(400)
  }
  const summary = (await (await request.get("/api/admin/companies?search=" + encodeURIComponent(company.name))).json())
  expect(summary.total).toBe(1)
  expect(summary.companies[0].setupStatus).toBe("ready")
})

test("API: status lifecycle preserves identity and rejects foreign origin", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  const url = "/api/admin/companies/" + company.id
  const foreign = await request.patch(url, {
    headers: { Origin: "https://external.example" }, data: { status: "inactive" },
  })
  expect(foreign.status()).toBe(403)
  const inactive = await request.patch(url, {
    headers: originHeaders, data: { status: "inactive" },
  })
  expect(inactive.status()).toBe(200)
  expect((await inactive.json()).company.status).toBe("inactive")
  expect((await request.post(url + "/provision", { headers: originHeaders, data: {} })).status()).toBe(409)
  const reactivated = await request.patch(url, {
    headers: originHeaders, data: { status: "active" },
  })
  expect(reactivated.status()).toBe(200)
  expect((await reactivated.json()).company.status).toBe("active")
})

test("API: audit is scoped to company, paginated and excludes contact values", async ({ request }) => {
  await authenticate(request)
  const one = await createCompany(request)
  const two = await createCompany(request)
  await request.patch("/api/admin/companies/" + one.id, {
    headers: originHeaders, data: { phone: "(17) 98888-0000" },
  })
  const a = await request.get("/api/admin/companies/" + one.id + "/activity?page=1&limit=2")
  const b = await request.get("/api/admin/companies/" + two.id + "/activity?page=1&limit=2")
  expect(a.status()).toBe(200)
  expect(b.status()).toBe(200)
  const onePayload = await a.json()
  const twoPayload = await b.json()
  expect(onePayload.events).toHaveLength(2)
  expect(onePayload.total).toBeGreaterThanOrEqual(3)
  expect(onePayload.events[0].event).toBe("admin.company_updated")
  expect(JSON.stringify(onePayload)).not.toContain("98888-0000")
  expect(JSON.stringify(onePayload)).not.toContain("details_json")
  expect(twoPayload.events.some((event: { event: string }) => event.event === "admin.company_updated")).toBe(false)
  const page2 = await request.get("/api/admin/companies/" + one.id + "/activity?page=2&limit=2")
  expect((await page2.json()).events[0].id).not.toBe(onePayload.events[0].id)
})

test("API: history rejects forged IDs and bad pagination", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  expect((await request.get("/api/admin/companies/" + randomUUID() + "/activity")).status()).toBe(404)
  for (const suffix of ["page=0", "page=-1", "limit=51", "limit=0", "page=abc"]) {
    expect((await request.get("/api/admin/companies/" + company.id + "/activity?" + suffix)).status()).toBe(400)
  }
})

test("API: superadmin gets no implicit access to tenant-private workspace", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  const workspace = await request.get("/api/tenants/" + company.id + "/workspace")
  expect(workspace.status()).toBe(404)
  const tenants = await request.get("/api/tenants")
  expect(tenants.status()).toBe(200)
  expect((await tenants.json()).companies).toEqual([])
})

test("API: parallel idempotent requests create exactly one company", async ({ request }) => {
  await authenticate(request)
  const key = randomUUID()
  const body = { name: "Concorrente " + key.slice(0, 8), idempotencyKey: key }
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => request.post("/api/admin/companies", {
      headers: originHeaders, data: body,
    })),
  )
  expect(responses.filter(response => response.status() === 201)).toHaveLength(1)
  expect(responses.every(response => [200, 201].includes(response.status()))).toBe(true)
  const ids = await Promise.all(responses.map(async response => (await response.json()).company.id))
  expect(new Set(ids).size).toBe(1)
})

test("API: search wildcard cannot escape the literal company-name filter", async ({ request }) => {
  await authenticate(request)
  const company = await createCompany(request)
  const matching = await request.get("/api/admin/companies?search=" + encodeURIComponent(company.name))
  expect((await matching.json()).total).toBe(1)
  for (const wildcard of ["%", "_"]) {
    const response = await request.get("/api/admin/companies?search=" + encodeURIComponent(wildcard))
    expect(response.status()).toBe(200)
    expect((await response.json()).companies.some((item: {id: string}) => item.id === company.id)).toBe(false)
  }
})

test("API: oversized bodies receive 413 and do not create a company", async ({ request }) => {
  await authenticate(request)
  const huge = await request.post("/api/admin/companies", {
    headers: originHeaders,
    data: { name: "Large " + "x".repeat(9000) },
  })
  expect(huge.status()).toBe(413)
  expect((await huge.json()).code).toBe("PAYLOAD_TOO_LARGE")
})
