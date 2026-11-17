import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"

const origin = "http://127.0.0.1:5173"

test("Superadmin reports use real company activity and never fabricate financial results", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  // Wait for authenticated Superadmin UI before a full page navigation.
  // Otherwise the login POST can be aborted and the session cookie never stored.
  await expect(page.getByRole("heading", { name: "Visão geral do Superadmin Planora" })).toHaveCount(1)
  await page.goto("/superadmin/reports")
  await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible()
  await expect(page.getByRole("banner").getByText("Relatórios", { exact: true })).toBeVisible()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await expect(page.getByText("Novos cadastros por mês")).toBeVisible()
  await expect(page.getByRole("link", { name: /Exportar CSV/ })).toHaveAttribute(
    "href", "/api/admin/companies/export.csv",
  )
  await expect(page.getByText(/Faturamento, cobranças e assinaturas ainda não estão integrados/)).toBeVisible()

  const name = "Relatorios QA " + randomUUID().slice(0, 8)
  const created = await page.request.post("/api/admin/companies", {
    headers: { Origin: origin },
    data: { name, idempotencyKey: randomUUID() },
  })
  expect(created.status()).toBe(201)
  await page.getByRole("button", { name: "Atualizar", exact: true }).click()
  // A company can have both registration and workspace audit entries.
  await expect(page.getByText(name).first()).toBeVisible()
  await page.getByRole("button", { name: "Ver empresas" }).click()
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible()
})

test("reports page works on narrow mobile viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  // Wait for authenticated Superadmin UI before a full page navigation.
  // Otherwise the login POST can be aborted and the session cookie never stored.
  await expect(page.getByRole("heading", { name: "Visão geral do Superadmin Planora" })).toHaveCount(1)
  await page.goto("/superadmin/reports")
  await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible()
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }))
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.viewport + 1)
})
