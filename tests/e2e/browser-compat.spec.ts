import { test, expect } from "@playwright/test"

test("login, dashboard, businesses and account security are compatible", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await page.goto("/superadmin/companies")
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
})
