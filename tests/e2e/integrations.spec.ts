import { test, expect } from "@playwright/test"

test("Superadmin integra WhatsApp click-to-chat e exportação CSV sem contas externas", async ({ page }) => {
  const companyName = "Contato WhatsApp Teste " + Date.now()
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Integrações", exact: true }).click()
  await expect(page).toHaveURL(/\/superadmin\/integrations$/)
  await expect(page.getByRole("heading", { name: "Integrações", exact: true })).toBeVisible()
  await expect(page.getByRole("heading", { name: "WhatsApp Business API" })).toBeVisible()
  await expect(page.getByText("Não há sincronização automática", { exact: false })).toBeVisible()

  const downloadPromise = page.waitForEvent("download")
  await page.getByRole("link", { name: "Exportar empresas (CSV)" }).click()
  const downloaded = await downloadPromise
  expect(downloaded.suggestedFilename()).toBe("planora-empresas.csv")

  await page.getByRole("button", { name: "Ver contatos das empresas" }).click()
  await expect(page).toHaveURL(/\/superadmin\/companies$/)
  await page.getByRole("button", { name: "Criar empresa" }).first().click()
  await page.locator("#company-name").fill(companyName)
  await page.locator("#company-phone").fill("(17) 99999-2222")
  await page.getByRole("dialog").getByRole("button", { name: "Criar empresa" }).click()
  const row = page.getByRole("row", { name: new RegExp(companyName) })
  await expect(row).toBeVisible()
  const link = row.getByRole("link", { name: "Conversar com " + companyName + " no WhatsApp" })
  await expect(link).toHaveAttribute("href", "https://wa.me/5517999992222")
  await expect(link).toHaveAttribute("rel", "noopener noreferrer")
})
