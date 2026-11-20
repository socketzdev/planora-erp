import { test, expect } from "@playwright/test"

async function openSecurity(page: import("@playwright/test").Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
}

test("Superadmin security center loads real sessions, activity and guided safeguards",async ({page})=>{
  await openSecurity(page)
  await expect(page.getByText("Verificação de segurança")).toBeVisible()
  await expect(page.getByRole("heading", {name:"Sessões ativas"})).toBeVisible()
  await expect(page.getByText("Sessão atual")).toBeVisible()
  await expect(page.getByRole("heading", {name:"Atividade recente"})).toBeVisible()
  await expect(page.getByText(/Acesso com senha/).first()).toBeVisible()
  await expect(page.getByRole("button", {name:"Encerrar todas as sessões"})).toBeVisible()
  await expect(page.getByRole("button", {name:"Configurar autenticador"})).toBeVisible()
  await expect(page.getByRole("heading", {name:"Alterar senha"})).toBeVisible()
  const secrets=await page.locator('input[type="password"]').count()
  expect(secrets).toBeGreaterThan(0)
})

test("security enrollment stays local, can be cancelled without exposing the secret after cancel",async ({page})=>{
  await openSecurity(page)
  await page.getByLabel("Confirme sua senha para começar").fill("playwright-admin-password-123!")
  await page.getByRole("button", {name:"Configurar autenticador"}).click()
  await expect(page.getByRole("img", {name:/QR Code para configurar/})).toBeVisible()
  await expect(page.getByText(/gerado somente no seu navegador/i)).toBeVisible()
  await page.getByRole("button", {name:"Cancelar configuração"}).click()
  await expect(page.getByRole("img", {name:/QR Code para configurar/})).toHaveCount(0)
  await expect(page.getByRole("button", {name:"Configurar autenticador"})).toBeVisible()
})

test("security center mobile has no horizontal overflow and provides confirmation for session revocation",async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await openSecurity(page)
  await expect(page.getByRole("heading", {name:"Sessões ativas"})).toBeVisible()
  await page.getByRole("button", {name:"Encerrar todas as sessões"}).click()
  await expect(page.getByRole("dialog", {name:"Encerrar todas as sessões"})).toBeVisible()
  await expect(page.getByRole("dialog").getByLabel("Senha atual")).toBeVisible()
  await page.getByRole("dialog").getByRole("button", {name:"Cancelar"}).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  const width=await page.evaluate(()=>document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
})
