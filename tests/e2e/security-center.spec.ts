import { expect, test } from "@playwright/test"

async function login(page: import("@playwright/test").Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
}

test("central de segurança apresenta as proteções e preserva fluxos existentes", async ({ page }) => {
  await login(page)
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  await expect(page.getByText("CENTRAL DE PROTEÇÃO")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Autenticação em duas etapas" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Login por WhatsApp" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Alterar senha" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Sessões e dispositivos" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Encerrar todas as sessões" })).toBeEnabled()
  await expect(page.locator("body")).not.toContainText("Planora Food")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  )
})

test("erro no status do MFA não apresenta ativação falsa nem permite ações sensíveis", async ({ page }) => {
  await login(page)
  await page.route("**/api/auth/mfa/status", route => route.fulfill({
    status: 503, contentType: "application/json",
    body: JSON.stringify({ code: "TEMPORARILY_UNAVAILABLE", message: "Tente novamente." }),
  }))
  await page.goto("/superadmin/security")
  await expect(page.getByText("Não foi possível confirmar o autenticador.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Configurar autenticador" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Encerrar todas as sessões" })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Atualizar senha" })).toBeDisabled()
  await page.unroute("**/api/auth/mfa/status")
  await page.getByRole("button", { name: "Tentar novamente" }).click()
  await expect(page.getByRole("button", { name: "Configurar autenticador" })).toBeVisible()
})

test("alteração de senha exige confirmação correspondente antes de enviar", async ({ page }) => {
  await login(page)
  await page.goto("/superadmin/security")
  await page.locator("#security-current-password").fill("playwright-admin-password-123!")
  await page.locator("#security-new-password").fill("LongStrongSecret2026!ABC")
  await page.locator("#security-confirm-password").fill("AnotherLongSecret2026!")
  await expect(page.getByRole("button", { name: "Atualizar senha" })).toBeDisabled()
  await expect(page.getByText("As senhas não coincidem.")).toBeVisible()
  await page.locator("#security-confirm-password").fill("LongStrongSecret2026!ABC")
  await expect(page.getByRole("button", { name: "Atualizar senha" })).toBeEnabled()
})

test("encerrar todas as sessões exige senha e somente então chama a API", async ({ page }) => {
  await login(page)
  await page.goto("/superadmin/security")
  let calls = 0
  await page.route("**/api/auth/logout-all", async route => {
    calls++
    expect(route.request().method()).toBe("POST")
    expect(route.request().postDataJSON()).toEqual({ password: "playwright-admin-password-123!" })
    await route.fulfill({ status: 204 })
  })
  await page.getByRole("button", { name: "Encerrar todas as sessões" }).click()
  const dialog = page.getByRole("dialog", { name: "Encerrar todas as sessões?" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Encerrar todas", exact: true })).toBeDisabled()
  await dialog.getByLabel("Senha atual").fill("playwright-admin-password-123!")
  await dialog.getByRole("button", { name: "Encerrar todas", exact: true }).click()
  await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible()
  expect(calls).toBe(1)
})

test("navegação de segurança cabe em largura de celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test("atualizar estado preserva códigos de recuperação exibidos uma única vez", async ({ page }) => {
  await login(page)
  let enabled = false
  await page.route("**/api/auth/mfa/status", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ mfaEnabled: enabled, remainingRecoveryCodes: enabled ? 2 : 0 }),
  }))
  await page.route("**/api/auth/mfa/start", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({
      secret: "JBSWY3DPEHPK3PXP",
      otpauthUrl: "otpauth://totp/Planora:test@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Planora",
      expiresInSeconds: 300,
    }),
  }))
  await page.route("**/api/auth/mfa/confirm", route => {
    enabled = true
    return route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ recoveryCodes: ["RECOVERY-ONE", "RECOVERY-TWO"] }),
    })
  })
  await page.goto("/superadmin/security")
  await page.getByLabel("Confirme sua senha para começar").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Configurar autenticador" }).click()
  await expect(page.getByRole("img", { name: /QR Code para configurar/ })).toBeVisible()
  await page.locator("#mfa-confirm-code").fill("123456")
  await page.getByRole("button", { name: "Ativar autenticador" }).click()
  await expect(page.getByText("RECOVERY-ONE")).toBeVisible()
  await page.getByRole("button", { name: "Atualizar estado" }).click()
  await expect(page.getByText("RECOVERY-ONE")).toBeVisible()
  await page.getByRole("button", { name: "Já guardei os códigos" }).click()
  await expect(page.getByText("RECOVERY-ONE")).toHaveCount(0)
})
