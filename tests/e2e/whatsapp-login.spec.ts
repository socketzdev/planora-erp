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

