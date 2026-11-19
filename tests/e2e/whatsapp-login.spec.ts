import { expect, test } from "@playwright/test"

test("WhatsApp login exists but is disabled without Meta credentials", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "WhatsApp", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Entrar com WhatsApp" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Receber código no WhatsApp" })).toBeDisabled()
  await expect(page.getByText("A autenticação pelo WhatsApp ainda precisa das credenciais")).toBeVisible()
  await page.getByRole("button", { name: "E-mail e senha" }).click()
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible()
})


test("Security page exposes unlink when WhatsApp provider is disabled", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", {name:"Entrar",exact:true}).click()
  await expect(page.getByRole("heading",{name:"Visão geral do Superadmin Planora"})).toBeVisible()
  await page.route("**/api/auth/whatsapp/status", route => route.fulfill({
    status:200,contentType:"application/json",
    body:JSON.stringify({enabled:false,phone:"+5516999999999"}),
  }))
  await page.goto("/superadmin/security")
  await expect(page.getByRole("button",{name:"Desvincular WhatsApp"})).toBeVisible()
  await expect(page.getByRole("button",{name:"Vincular meu WhatsApp"})).toHaveCount(0)
})
