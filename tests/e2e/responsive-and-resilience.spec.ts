import { test, expect, type Page } from "@playwright/test"

async function login(page: Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
}

for (const width of [320, 390, 768, 1440]) {
  test("UI: sem rolagem horizontal global no dashboard e empresas a " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await login(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1)
    await page.goto("/superadmin/companies")
    await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Criar empresa" }).last()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1)
  })
}

test("UI: Escape cancela modal, reseta etapas e não cria empresa", async ({ page }) => {
  await login(page)
  const trigger = page.getByRole("button", { name: "Criar empresa" }).first()
  await trigger.click()
  const dialog = page.getByRole("dialog", { name: "Criar empresa" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("heading", { name: "Qual é o tipo de empresa?" })).toBeVisible()
  await dialog.getByRole("button", { name: "Continuar" }).click()
  await expect(page.locator("#company-name")).toBeVisible()
  await page.locator("#company-name").fill("Descartar pelo teclado")
  await page.keyboard.press("Escape")
  await expect(dialog).not.toBeVisible()
  await trigger.click()
  await expect(dialog.getByRole("heading", { name: "Qual é o tipo de empresa?" })).toBeVisible()
  await dialog.getByRole("button", { name: "Continuar" }).click()
  await expect(page.locator("#company-name")).toHaveValue("")
})

test("UI: falha de rede na listagem mostra erro sem reaproveitar dados antigos", async ({ page }) => {
  await login(page)
  await page.goto("/superadmin/companies")
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
  await page.getByRole("textbox", { name: "Buscar empresas" }).fill("BuscaRede" + Date.now())
  await expect(page.getByText("Nenhuma empresa encontrada.")).toBeVisible()
  await page.route("**/api/admin/companies?*", route => route.abort("failed"))
  await page.getByRole("button", { name: "Atualizar empresas" }).click()
  await expect(page.getByRole("alert")).toContainText("Não foi possível acessar o servidor")
  await expect(page.getByText("Nenhuma empresa encontrada.")).not.toBeVisible()
})
