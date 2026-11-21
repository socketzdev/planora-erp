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
    await expect(page.locator("[data-planora-company-mobile-list]")).toHaveCSS("display", "grid")
    await expect(page.locator("[data-company-mobile-row], [data-planora-company-empty]").first()).toBeVisible()
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeHidden()
    const tabbar = page.getByRole("navigation", { name: "Navegação principal do celular" })
    await expect(tabbar).toBeVisible()
    await expect(tabbar.getByRole("button")).toHaveCount(5)
    if (testInfo.project.name === "webkit-iphone") {
      const systemFont = await page.locator("[data-planora-ios-header]").evaluate(el => getComputedStyle(el).fontFamily)
      expect(systemFont).toContain("-apple-system")
      const portalFontVariable = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--planora-ios-font").trim()
      )
      expect(portalFontVariable).toContain("-apple-system")
      const glass = await tabbar.evaluate(el => {
        const layer = el.firstElementChild
        if (!layer) return { blur: "none", bottom: -1, width: 0 }
        const style = getComputedStyle(layer)
        return {
          blur: style.backdropFilter || style.getPropertyValue("-webkit-backdrop-filter"),
          bottom: el.getBoundingClientRect().bottom,
          width: layer.getBoundingClientRect().width,
        }
      })
      expect(glass.blur).not.toBe("none")
      expect(glass.bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 1)
      expect(glass.width).toBeLessThanOrEqual(page.viewportSize()!.width)
      const tapSizes = await tabbar.getByRole("button").evaluateAll(items =>
        items.map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }))
      )
      expect(tapSizes.every(item => item.width >= 44 && item.height >= 44)).toBe(true)
      await expect(tabbar.locator('button[data-ios-tab="companies"][aria-current="page"] [data-ios-tab-icon]'))
        .toHaveCSS("background-image", /linear-gradient/)
      await expect(page.locator('[data-planora-ios-page="companies"] [data-slot="card"]').first())
        .toHaveCSS("border-radius", "22px")
    }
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
    await page.goto("/superadmin/companies")
    await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
    const wizard = page.locator('[data-planora-ios-dialog][data-company-create-wizard]')
    await expect(wizard).toBeVisible()
    const bottom = await wizard.evaluate(el => el.getBoundingClientRect().bottom)
    expect(bottom).toBeGreaterThanOrEqual(page.viewportSize()!.height - 2)
    expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 2)
    await testInfo.attach("webkit-iphone-company-sheet.png", {
      body: await page.screenshot({ animations: "disabled", fullPage: false }),
      contentType: "image/png",
    })
    await page.keyboard.press("Escape")
  }
})
