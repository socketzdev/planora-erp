import { test, expect, request as contexts, type APIRequestContext } from "@playwright/test"
import { randomUUID as uuid } from "node:crypto"

const origin = "http://127.0.0.1:5173"
const headers = { Origin: origin }
const password = "Review-Strong-Password-2026!"

async function fixture(admin: APIRequestContext, waiter: APIRequestContext, ownerPage?: APIRequestContext) {
  async function post(request: APIRequestContext, path: string, data: object, expected: number) {
    const response = await request.post(path, { headers, data })
    expect(response.status(), await response.text()).toBe(expected)
    return response.json()
  }
  await post(admin, "/api/auth/login", {
    email: "playwright-admin@example.test", password: "playwright-admin-password-123!",
  }, 200)
  const { company } = await post(admin, "/api/admin/companies", {
    name: "Restaurante QA " + uuid().slice(0, 8), idempotencyKey: uuid(), planCode: "core",
  }, 201)
  async function invite(request: APIRequestContext, role: string) {
    const email = "qa-" + uuid() + "@example.test"
    const { invitation } = await post(admin, "/api/admin/companies/" + company.id + "/team", { email, role }, 201)
    await post(request, "/api/team/invitations/accept", { token: invitation.token, password }, 201)
    await post(request, "/api/auth/login", { email, password }, 200)
  }
  const owner = ownerPage ?? await contexts.newContext({ baseURL: origin })
  await invite(owner, "owner")
  await invite(waiter, "waiter")
  const base = "/api/tenants/" + company.id + "/food"
  const { category } = await post(owner, base + "/categories", { name: "Cardápio QA", idempotencyKey: uuid() }, 201)
  const { product } = await post(owner, base + "/products", { name: "Prato QA", priceCents: 2000, categoryId: category.id, idempotencyKey: uuid() }, 201)
  const tables = []
  for (const number of [1, 2, 3, 4]) {
    const { table } = await post(owner, base + "/tables", { number, idempotencyKey: uuid() }, 201)
    tables.push(table)
  }
  async function open(tableId: string, guestName: string) {
    return post(owner, base + "/checks", { checkId: uuid(), tableId, guestName, idempotencyKey: uuid() }, 201)
  }
  function order(checkId: string) {
    return post(waiter, base + "/orders", {
      idempotencyKey: uuid(), channel: "table", checkId, confirmed: true,
      items: [{ productId: product.id, quantity: 1 }],
    }, 201)
  }
  return { owner, base, tables, open, order }
}

test("o garçom mantém rascunhos separados por comanda", async ({ request, page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixtureData = await fixture(request, page.request)
  try {
    await fixtureData.open(fixtureData.tables[0].id, "Mesa primeira")
    await fixtureData.open(fixtureData.tables[1].id, "Mesa segunda")
    await page.goto("/")
    await page.getByRole("button", { name: /Mesa 1/ }).click()
    await page.getByRole("button", { name: "Adicionar Prato QA" }).click()
    await page.getByRole("button", { name: "Mesas", exact: true }).click()
    await page.getByRole("button", { name: /Mesa 2/ }).click()
    await expect(page.getByRole("button", { name: "Revisar e confirmar pedido" })).toBeDisabled()
    await page.getByRole("button", { name: "Mesas", exact: true }).click()
    await page.getByRole("button", { name: /Mesa 1/ }).click()
    await page.getByRole("button", { name: "Revisar e confirmar pedido" }).click()
    const review = page.getByRole("dialog", { name: "Conferir antes de enviar" })
    await expect(review).toContainText("Mesa primeira")
    await expect(review).toContainText("1× Prato QA")
  } finally { await fixtureData.owner.dispose() }
})

test("o garçom recupera um conflito offline sem travar outras mesas", async ({ request, page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixtureData = await fixture(request, page.request)
  try {
    await page.goto("/")
    await expect(page.getByRole("button", { name: /Mesa 4/ })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => Boolean(localStorage.getItem("planora-food-offline-scope-v1")))).toBe(true)
    await context.setOffline(true)
    await expect(page.getByText("Modo offline · dados locais")).toBeVisible()
    for (const number of [3, 4]) {
      await page.getByRole("button", { name: "Mesas", exact: true }).click()
      await page.getByRole("button", { name: new RegExp("Mesa " + number) }).click()
      await page.getByPlaceholder("Nome para identificar a comanda").fill("Cliente teste " + number)
      await page.getByRole("button", { name: "Abrir comanda", exact: true }).click()
      await expect(page.getByText((number-2) + " pendente(s)", { exact: true })).toBeVisible()
    }
    await fixtureData.open(fixtureData.tables[2].id, "Cliente atendido no caixa")
    await context.setOffline(false)
    await expect(page.getByText("Conectado ao restaurante")).toBeVisible()
    await page.getByRole("button", { name: /Pendentes/ }).click()
    await page.getByRole("button", { name: "Sincronizar agora" }).click()
    await expect(page.getByText("1 enviado(s). Revise 1 conflito(s) nos pendentes.")).toBeVisible()
    await expect(page.getByText("Em revisão", { exact: true })).toBeVisible()
    await expect(page.getByText("A mesa já tem uma comanda aberta.")).toBeVisible()
    const response = await fixtureData.owner.get(fixtureData.base + "/snapshot")
    const { snapshot } = await response.json()
    expect(snapshot.tables.find((table: {number:number}) => table.number === 3).guestName).toBe("Cliente atendido no caixa")
    expect(snapshot.tables.find((table: {number:number}) => table.number === 4).guestName).toBe("Cliente teste 4")
    await page.getByRole("button", { name: "Descartar rascunho" }).click()
    const dialog = page.getByRole("dialog", { name: "Descartar rascunho local?" })
    await dialog.getByRole("button", { name: "Descartar", exact: true }).click()
    await expect(page.getByText("0 comando(s) aguardando confirmação do servidor.")).toBeVisible()
  } finally { await fixtureData.owner.dispose() }
})

test("a comanda abre o diálogo do sistema uma vez e registra confirmação de papel", async ({ request, page }) => {
  const waiter = await contexts.newContext({ baseURL: origin })
  try {
    const fixtureData = await fixture(request, waiter, page.request)
    const { check } = await fixtureData.open(fixtureData.tables[0].id, "Cliente da impressão")
    await fixtureData.order(check.id)
    await page.addInitScript(() => {
      const count = { calls: 0 }
      Object.defineProperty(window, "print", { value: () => { count.calls++ } })
      Object.defineProperty(window, "reviewPrintCount", { get: () => count.calls })
    })
    await page.goto("/")
    await page.getByRole("button", { name: "Impressão", exact: true }).click()
    await page.getByRole("button", { name: "Imprimir", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Conferir comanda" })
    await expect(dialog.getByRole("button", { name: "Saiu no papel" })).toBeDisabled()
    await dialog.getByRole("button", { name: "Abrir impressão do sistema" }).click()
    await expect(dialog.getByRole("button", { name: "Abrir impressão do sistema" })).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "reviewPrintCount"))).toBe(1)
    await dialog.getByRole("button", { name: "Saiu no papel" }).click()
    await expect(page.getByText("Confirmada", { exact: true })).toBeVisible()
    await expect(dialog).toBeHidden()
  } finally { await waiter.dispose() }
})
