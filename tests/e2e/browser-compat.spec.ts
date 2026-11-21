import { test, expect } from "@playwright/test"

test("login, dashboard, businesses and account security are compatible", async ({ page }, testInfo) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await page.goto("/superadmin/companies")
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
  const mobile = (page.viewportSize()?.width ?? 1440) < 768
  if (mobile) {
    await expect(page.locator("[data-planora-company-mobile-list]")).toBeVisible()
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeHidden()
    const tabbar = page.getByRole("navigation", { name: "Navegação principal do celular" })
    await expect(tabbar).toBeVisible()
    await expect(tabbar.getByRole("button")).toHaveCount(5)
  } else {
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeVisible()
    await expect(page.locator("[data-planora-company-mobile-list]")).toBeHidden()
    await expect(page.locator("[data-planora-ios-tabbar]")).toBeHidden()
  }
  if (testInfo.project.name === "webkit-iphone") {
    await testInfo.attach("webkit-iphone-companies.png", {
      body: await page.screenshot({ animations: "disabled", fullPage: false }),
      contentType: "image/png",
    })
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width + 1)
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  if (testInfo.project.name === "webkit-iphone") {
    const settings = page.getByRole("navigation", { name: "Navegação das configurações de segurança" })
    await expect(settings).toBeVisible()
    await expect(settings.getByRole("link")).toHaveCount(4)
    await testInfo.attach("webkit-iphone-security.png", {
      body: await page.screenshot({ animations: "disabled", fullPage: false }),
      contentType: "image/png",
    })
  }
})
