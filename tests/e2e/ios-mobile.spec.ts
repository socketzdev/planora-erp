import { test, expect, type Page } from "@playwright/test"

async function signIn(page: Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
}

for (const width of [320, 375, 390, 430]) {
  test("iOS mobile "+width+"px: nav, companies, more drawer and no overflow", async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await signIn(page)
    const tabs = page.getByRole("navigation", { name: "Navegação principal do celular" })
    await expect(tabs).toBeVisible()
    const boxes = await tabs.locator("button").evaluateAll(buttons =>
      buttons.map(button => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height }))
    )
    expect(boxes).toHaveLength(5)
    for (const size of boxes) {
      expect(size.width).toBeGreaterThanOrEqual(44)
      expect(size.height).toBeGreaterThanOrEqual(44)
    }

    await tabs.getByRole("button", { name: "Empresas" }).click()
    await expect(page).toHaveURL(/\/superadmin\/companies$/)
    await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
    await expect(page.locator("[data-planora-company-mobile-list]")).toBeVisible()
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeHidden()
    await expect(page.getByRole("link", { name: "Exportar empresas em CSV" })).toBeVisible()
    const search = page.getByRole("textbox", { name: "Buscar empresas" })
    await search.focus()
    await expect(tabs).toHaveCSS("opacity", "0")
    await search.blur()
    await expect(tabs).toHaveCSS("opacity", "1")

    await expect(tabs.getByRole("button", { name: "Empresas" })).toHaveAttribute("aria-current", "page")
    for (const [destination, path] of [
      ["Relatórios", /\/superadmin\/reports$/],
      ["Financeiro", /\/superadmin\/financeiro$/],
      ["Início", /\/superadmin$/],
    ] as const) {
      await tabs.getByRole("button", { name: destination }).click()
      await expect(page).toHaveURL(path)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1)
    }
    await tabs.getByRole("button", { name: "Empresas" }).click()

    await tabs.getByRole("button", { name: "Mais seções" }).click()
    await expect(page.locator('[data-sidebar="sidebar"][data-mobile="true"]')).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.locator('[data-sidebar="sidebar"][data-mobile="true"]')).not.toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1)
  })
}

test("desktop 1440px: keeps the original sidebar, zoom and header; iOS tab bar hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page)
  await expect(page.locator("[data-planora-ios-tabbar]")).toBeHidden()
  await expect(page.locator("[data-planora-ios-header]")).toBeVisible()
  await expect(page.getByRole("button", { name: "Recolher ou expandir navegação" })).toBeVisible()
  const zoom = await page.locator("#planora-main-scroll > div").evaluate(element =>
    getComputedStyle(element).zoom
  )
  expect(Number.parseFloat(zoom)).toBeCloseTo(1.05, 2)
  await expect(page.locator('[data-slot="sidebar-container"]')).toBeVisible()
  await page.getByRole("button", { name: "Empresas", exact: true }).first().click()
  await expect(page.locator("[data-planora-company-desktop-table]")).toBeVisible()
  await expect(page.locator("[data-planora-company-mobile-list]")).toBeHidden()
})

for (const width of [768, 1024]) {
  test("desktop breakpoint "+width+"px: iOS-only navigation stays hidden", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await signIn(page)
    await expect(page.locator("[data-planora-ios-tabbar]")).toBeHidden()
    const zoom = await page.locator("#planora-main-scroll > div").evaluate(element => getComputedStyle(element).zoom)
    expect(Number.parseFloat(zoom)).toBeCloseTo(1.05, 2)
    await page.goto("/superadmin/companies")
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeVisible()
    await expect(page.locator("[data-planora-company-mobile-list]")).toBeHidden()
  })
}

test("iOS login form keeps native-sized inputs without Safari focus zoom", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  const login = page.locator("[data-planora-ios-login]")
  await expect(login).toBeVisible()
  const input = login.getByLabel("E-mail")
  await expect(input).toBeVisible()
  const font = await input.evaluate(el => getComputedStyle(el).fontSize)
  expect(Number.parseFloat(font)).toBeGreaterThanOrEqual(16)
})
