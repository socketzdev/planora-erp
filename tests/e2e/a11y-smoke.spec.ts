import { test, expect } from "@playwright/test"

test("login and MFA entry expose semantic landmarks, form labels and keyboard order", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("main")).toHaveCount(1)
  await expect(page.getByRole("heading", { level: 1, name: "Entrar no Planora" })).toBeVisible()
  const email = page.getByRole("textbox", { name: "E-mail" })
  const password = page.getByLabel("Senha")
  await email.focus()
  await expect(email).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(password).toBeFocused()
  await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible()
})

test("Superadmin reports have one main landmark, a heading and keyboard-operable controls", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  // Wait for authenticated Superadmin UI before a full page navigation.
  // Otherwise the login POST can be aborted and the session cookie never stored.
  await expect(page.getByRole("heading", { name: "Visão geral do Superadmin Planora" })).toHaveCount(1)
  await page.goto("/superadmin/reports")
  await expect(page.getByRole("main")).toHaveCount(1)
  await expect(page.getByRole("heading", { level: 1, name: "Relatórios" })).toBeVisible()
  const exportLink = page.getByRole("link", { name: "Exportar CSV" })
  await exportLink.focus()
  await expect(exportLink).toBeFocused()
  await expect(exportLink).toHaveAttribute("href", "/api/admin/companies/export.csv")
  await page.getByRole("button", { name: "Ver empresas" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
})
