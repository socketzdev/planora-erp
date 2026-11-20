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
  const name="Notificação E2E "+randomUUID().slice(0,8)
  const created=await page.request.post("/api/admin/companies",{
    data:{name,idempotencyKey:randomUUID()},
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
