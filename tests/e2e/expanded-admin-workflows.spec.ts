import { test, expect, type APIRequestContext } from "@playwright/test"
import { randomUUID } from "node:crypto"

const origin = { Origin: "http://127.0.0.1:5173" }

async function admin(request: APIRequestContext) {
  const login = await request.post("/api/auth/login", {
    headers: origin,
    data: { email: "playwright-admin@example.test", password: "playwright-admin-password-123!" },
  })
  expect(login.status()).toBe(200)
}
async function company(request: APIRequestContext, name: string) {
  const res = await request.post("/api/admin/companies", {
    headers: origin, data: { name, idempotencyKey: randomUUID() },
  })
  expect(res.status()).toBe(201)
  return (await res.json()).company as { id: string; name: string; status: string }
}

test("20 company lifecycle registrations preserve pagination, search, and status filters", async ({ request }) => {
  await admin(request)
  const prefix = "Regression " + randomUUID().slice(0, 8)
  const created = []
  for (let i = 0; i < 20; i++) {
    const item = await company(request, prefix + " " + String(i).padStart(2, "0"))
    created.push(item)
    if (i % 4 === 0) {
      const changed = await request.patch("/api/admin/companies/" + item.id, {
        headers: origin, data: { status: "inactive" },
      })
      expect(changed.status()).toBe(200)
    }
  }
  const page1 = await request.get("/api/admin/companies?search=" + prefix + "&limit=7&page=1")
  const page2 = await request.get("/api/admin/companies?search=" + prefix + "&limit=7&page=2")
  const p1 = await page1.json(), p2 = await page2.json()
  expect(p1.total).toBe(20)
  expect(p1.companies).toHaveLength(7)
  expect(p2.companies).toHaveLength(7)
  expect(new Set([...p1.companies, ...p2.companies].map((row: {id: string}) => row.id)).size).toBe(14)
  const inactive = await (await request.get("/api/admin/companies?search=" + prefix + "&status=inactive&limit=100")).json()
  expect(inactive.total).toBe(5)
  const active = await (await request.get("/api/admin/companies?search=" + prefix + "&status=active&limit=100")).json()
  expect(active.total).toBe(15)
  const unknown = await (await request.get("/api/admin/companies?search=" + prefix + "&page=1000&limit=7")).json()
  expect(unknown.page).toBe(3)
  expect(unknown.companies).toHaveLength(6)
})

test("company mutations keep immutable metadata and activity isolated", async ({ request }) => {
  await admin(request)
  const one = await company(request, "One " + randomUUID())
  const two = await company(request, "Two " + randomUUID())
  const update = await request.patch("/api/admin/companies/" + one.id, {
    headers: origin,
    data: { name: "Edited " + one.id.slice(0, 8), phone: "(17) 99999-2222", status: "inactive" },
  })
  expect(update.status()).toBe(200)
  expect((await update.json()).changed).toBe(true)
  const activity = await (await request.get("/api/admin/companies/" + one.id + "/activity?page=1&limit=50")).json()
  expect(activity.events.map((row: {event: string}) => row.event)).toContain("admin.company_status_changed")
  expect(activity.events.map((row: {event: string}) => row.event)).toContain("admin.company_updated")
  expect(JSON.stringify(activity)).not.toContain("99999-2222")
  const other = await (await request.get("/api/admin/companies/" + two.id + "/activity")).json()
  expect(other.events.map((row: {event: string}) => row.event)).not.toContain("admin.company_updated")
  const immutable = await request.patch("/api/admin/companies/" + one.id, {
    headers: origin, data: { setupStatus: "ready", platform: "food" },
  })
  expect(immutable.status()).toBe(400)
  const unchanged = await request.get("/api/admin/companies?search=Edited%20" + one.id.slice(0, 8))
  expect((await unchanged.json()).companies[0].status).toBe("inactive")
})

test("CSV export includes filtered records only and spreadsheet formula is neutralized", async ({ request }) => {
  await admin(request)
  const key = randomUUID().slice(0, 8)
  const prefix = "ExportAudit" + key
  const first = await company(request, prefix + " Visible")
  await company(request, "Other " + randomUUID())
  const response = await request.get("/api/admin/companies/export.csv?search=" + prefix)
  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toContain("text/csv")
  const csv = await response.text()
  expect(csv).toContain(first.id)
  expect(csv).toContain(prefix + " Visible")
  expect(csv).not.toContain("Other " + key)
  const dangerous = await company(request, "=1+1 " + randomUUID().slice(0, 8))
  const injection = await request.get("/api/admin/companies/export.csv?search=" + encodeURIComponent(dangerous.name))
  expect(injection.status()).toBe(200)
  expect(await injection.text()).toContain('"\\t=1+1'.replace("\\t", "\t"))
})

test("invalid list and history pagination cannot return unbounded data", async ({ request }) => {
  await admin(request)
  const item = await company(request, "Bounds " + randomUUID())
  for (const query of ["page=0", "page=-1", "page=1000001", "limit=0", "limit=101", "limit=invalid", "status=deleted"]) {
    const response = await request.get("/api/admin/companies?" + query)
    expect(response.status(), query).toBe(400)
  }
  for (const query of ["page=0", "page=-1", "page=100001", "limit=0", "limit=51", "limit=abc"]) {
    const response = await request.get("/api/admin/companies/" + item.id + "/activity?" + query)
    expect(response.status(), query).toBe(400)
  }
})

test("50 concurrent idempotent HTTP creates have a single durable company", async ({ request }) => {
  await admin(request)
  const idempotencyKey = randomUUID()
  const name = "Atomic QA " + idempotencyKey.slice(0, 8)
  const responses = await Promise.all(Array.from({ length: 50 }, () =>
    request.post("/api/admin/companies", { headers: origin, data: { name, idempotencyKey } })))
  const statuses = responses.map(response => response.status())
  expect(statuses.filter(status => status === 201)).toHaveLength(1)
  expect(statuses.every(status => status === 200 || status === 201)).toBe(true)
  const ids = await Promise.all(responses.map(async response => (await response.json()).company.id as string))
  expect(new Set(ids).size).toBe(1)
  const events = await (await request.get("/api/admin/companies/" + ids[0] + "/activity")).json()
  expect(events.events.filter((item: {event: string}) => item.event === "admin.company_created")).toHaveLength(1)
})
