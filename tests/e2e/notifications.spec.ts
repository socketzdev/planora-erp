import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"

async function enterSuperadmin(page: import("@playwright/test").Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByRole("button", { name: /^Notificações/ })).toBeVisible()
}

test("notificações reais: evento, contador, leitura, arquivamento e restauração", async ({page}) => {
  await enterSuperadmin(page)
  const bell=page.getByRole("button",{name:/^Notificações/})
  const created=await page.request.post("/api/admin/companies",{
    data:{name:`Empresa de notificações ${randomUUID()}`,idempotencyKey:randomUUID()},
    headers:{Origin:new URL(page.url()).origin},
  })
  expect(created.status()).toBe(201)
  await page.reload()
  await expect(page.getByRole("button",{name:/Notificações, [1-9]/})).toBeVisible()
  await bell.click()
  const sheet=page.locator("[data-planora-notifications]")
  await expect(sheet).toBeVisible()
  await expect(sheet.getByText("Empresa cadastrada").first()).toBeVisible()

  await sheet.getByRole("button",{name:/Marcar como lida: Empresa cadastrada/}).first().click()
  await sheet.getByRole("button",{name:/Arquivar: Empresa cadastrada/}).first().click()
  await sheet.getByRole("tab",{name:"Arquivadas"}).click()
  await expect(sheet.getByText("Empresa cadastrada").first()).toBeVisible()
  await sheet.getByRole("button",{name:/Restaurar: Empresa cadastrada/}).first().click()
  await sheet.getByRole("tab",{name:"Todas"}).click()
  await expect(sheet.getByText("Empresa cadastrada").first()).toBeVisible()
})

test("notificações: preferências Radix e painel acessível no mobile", async ({page}) => {
  await page.setViewportSize({width:375,height:812})
  await enterSuperadmin(page)
  await page.getByRole("button",{name:/^Notificações/}).click()
  const sheet=page.locator("[data-planora-notifications]")
  await expect(sheet).toBeVisible()
  const panel=await sheet.boundingBox()
  expect(panel).not.toBeNull()
  expect(panel!.width).toBeLessThanOrEqual(377)
  await sheet.getByRole("tab",{name:"Ajustes"}).click()
  const companies=sheet.getByRole("switch",{name:"Receber notificações de empresas"})
  await expect(companies).toBeVisible()
  const original=await companies.getAttribute("data-state")
  await companies.click()
  await expect(companies).toHaveAttribute("data-state",original==="checked"?"unchecked":"checked")
  await companies.click()
  await expect(companies).toHaveAttribute("data-state",original??"checked")
  const security=sheet.getByRole("switch",{name:"Notificações de segurança obrigatórias"})
  await expect(security).toBeDisabled()
  await sheet.getByRole("tab",{name:"Não lidas"}).click()
  await expect(sheet.getByLabel("Filtrar categoria")).toBeVisible()
})

test("um contador atrasado não desfaz a leitura de notificações", async ({ page }) => {
  await enterSuperadmin(page)
  const created = await page.request.post("/api/admin/companies", {
    data: { name: `Empresa para contador ${randomUUID()}`, idempotencyKey: randomUUID() },
    headers: { Origin: new URL(page.url()).origin },
  })
  expect(created.status()).toBe(201)
  await page.getByRole("button", { name: /^Notificações/ }).click()
  const sheet = page.locator("[data-planora-notifications]")
  const readAll = sheet.getByRole("button", { name: "Ler todas" })
  await expect(readAll).toBeEnabled()

  const counted = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route("**/api/admin/notifications/count", async route => {
    const response = await route.fetch()
    counted.resolve()
    await release.promise
    await route.fulfill({ response })
  }, { times: 1 })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  try {
    await counted.promise
    await readAll.click()
    await expect(readAll).toBeDisabled()
    await expect(sheet.getByText(/não lidas$/)).toHaveCount(0)
    const delayedResponse = page.waitForResponse("**/api/admin/notifications/count")
    release.resolve()
    await (await delayedResponse).finished()
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(readAll).toBeDisabled()
  } finally { release.resolve() }
})

