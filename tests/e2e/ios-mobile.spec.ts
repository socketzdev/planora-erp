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
    await expect(tabs).toHaveCSS("visibility", "hidden")
    await expect(tabs).toBeHidden()
    await search.blur()
    await expect(tabs).toHaveCSS("opacity", "1")
    await expect(tabs).toHaveCSS("visibility", "visible")
    await expect(tabs).toBeVisible()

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
    const moreDrawer = page.locator('[data-sidebar="sidebar"][data-mobile="true"]')
    await expect(moreDrawer).toBeVisible()
    await expect(moreDrawer.getByRole("button", { name: "Segurança", exact: true })).toBeVisible()
    await expect(moreDrawer.getByRole("button", { name: "Integrações", exact: true })).toBeVisible()
    await expect(moreDrawer.getByRole("button", { name: "Equipe administrativa", exact: true })).toBeVisible()
    await expect(moreDrawer.locator("[data-planora-sidebar-highlight]")).toBeHidden()
    const closeMenu = moreDrawer.getByRole("button", { name: "Fechar menu" })
    await expect(closeMenu).toBeVisible()
    const closeSize = await closeMenu.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })
    expect(closeSize.width).toBeGreaterThanOrEqual(44)
    expect(closeSize.height).toBeGreaterThanOrEqual(44)
    await closeMenu.click()
    await expect(moreDrawer).not.toBeVisible()
    await tabs.getByRole("button", { name: "Mais seções" }).click()
    await expect(moreDrawer).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(moreDrawer).not.toBeVisible()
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


test("iPhone 390px: Settings-style Security rows use real iOS grouped navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
  const nav = page.getByRole("navigation", { name: "Navegação das configurações de segurança" })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole("link")).toHaveCount(4)
  const appearance = await nav.evaluate(el => {
    const style = getComputedStyle(el)
    const item = el.querySelector("a")
    return { radius: style.borderRadius, bg: style.backgroundColor, rowHeight: item?.getBoundingClientRect().height ?? 0 }
  })
  expect(Number.parseFloat(appearance.radius)).toBeGreaterThanOrEqual(18)
  expect(appearance.rowHeight).toBeGreaterThanOrEqual(44)
  expect(appearance.bg).not.toBe("rgba(0, 0, 0, 0)")
})

test("iPhone 390px: portaled creation dialog and select menus follow mobile styles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto("/superadmin/companies")
  await page.getByRole("combobox", { name: "Filtrar por status" }).click()
  const menu = page.locator('[data-slot="select-content"]')
  await expect(menu).toBeVisible()
  const optionHeight = await page.locator('[data-slot="select-item"]').first().evaluate(el => el.getBoundingClientRect().height)
  expect(optionHeight).toBeGreaterThanOrEqual(44)
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  const wizard = page.locator('[data-planora-ios-dialog][data-company-create-wizard]')
  await expect(wizard).toBeVisible()
  const size = await wizard.evaluate(el => ({
    height: el.getBoundingClientRect().height,
    width: el.getBoundingClientRect().width,
    radius: getComputedStyle(el).borderRadius,
  }))
  expect(size.height).toBeLessThanOrEqual(844)
  expect(size.width).toBeLessThanOrEqual(390)
  expect(Number.parseFloat(size.radius)).toBeGreaterThanOrEqual(24)
  await wizard.getByRole("button", { name: "Continuar" }).click()
  const nameInput = wizard.locator("#company-name")
  await expect(nameInput).toBeVisible()
  expect(Number.parseFloat(await nameInput.evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
  await page.keyboard.press("Escape")
  await expect(wizard).toBeHidden()
})

test("iPhone 390px: real company card actions work end-to-end", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto("/superadmin/companies")
  const name = "Empresa Mobile iOS " + Date.now()
  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  const wizard = page.locator("[data-company-create-wizard]")
  await expect(wizard.getByRole("radio", { name: "Planora Food" })).toBeChecked()
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await wizard.locator("#company-name").fill(name)
  await wizard.locator("#company-phone").fill("(17) 99999-2222")
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await expect(wizard.getByLabel("E-mail do primeiro proprietário")).toBeVisible()
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await expect(wizard.getByLabel("Plano da empresa")).toBeEnabled()
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await expect(wizard.getByRole("heading", { name: "Tudo pronto para criar?" })).toBeVisible()
  await wizard.getByRole("button", { name: "Criar empresa" }).click()
  const progress = page.locator("[data-company-create-progress]")
  await expect(progress.getByRole("heading", { name: "Concluído!" })).toBeVisible()
  await progress.getByRole("button", { name: "Concluir" }).click()
  await page.getByRole("textbox", { name: "Buscar empresas" }).fill(name)
  const card = page.locator("[data-company-mobile-row]").filter({ hasText: name })
  await expect(card).toBeVisible()
  await expect(card.getByText("Estrutura preparada")).toBeVisible()
  await card.getByRole("button", { name: "Ver estrutura de " + name }).click()
  const structure = page.getByRole("dialog", { name: "Estrutura da empresa" })
  await expect(structure).toBeVisible()
  await structure.getByRole("button", { name: "Concluir" }).click()
  await card.getByRole("button", { name: "Desativar " + name }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click()
  await expect(card.getByText("Inativa", { exact: true })).toBeVisible()
  await card.getByRole("button", { name: "Abrir detalhes de " + name }).click()
  await expect(page.getByRole("heading", { name })).toBeVisible()
  await expect(page).toHaveURL(/\\/superadmin\\/companies\\/[a-f0-9-]{36}$/)
})

test("iPhone 390px: notification sheet has a 44px close button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.locator("[data-planora-notification-bell]").click()
  const sheet = page.locator("[data-planora-notifications]")
  await expect(sheet).toBeVisible()
  const close = sheet.locator(":scope > button")
  await expect(close).toBeVisible()
  const hit = await close.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return { width: rect.width, height: rect.height }
  })
  expect(hit.width).toBeGreaterThanOrEqual(44)
  expect(hit.height).toBeGreaterThanOrEqual(44)
  await close.click()
  await expect(sheet).not.toBeVisible()
})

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

/**
 * Captures actual rendered UI from the test-fixture database. CircleCI stores
 * Playwright reports and test-results, so a reviewer can inspect pixels instead
 * of treating static CSS inspection as visual approval.
 */
test("visual QA artifacts: iPhone 390px and unchanged desktop 1440px", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)

  async function capture(label: string) {
    await testInfo.attach(label + ".png", {
      body: await page.screenshot({ animations: "disabled", fullPage: false }),
      contentType: "image/png",
    })
  }

  await capture("iphone-390-overview")
  await page.goto("/superadmin/companies")
  await expect(page.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
  await capture("iphone-390-companies")
  await page.goto("/superadmin/security")
  await expect(page.getByRole("navigation", { name: "Navegação das configurações de segurança" })).toBeVisible()
  await capture("iphone-390-security")
  await page.goto("/superadmin/companies")
  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  await expect(page.locator("[data-company-create-wizard]")).toBeVisible()
  await capture("iphone-390-company-wizard")
  await page.keyboard.press("Escape")

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/superadmin")
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await capture("desktop-1440-overview")
  await page.goto("/superadmin/companies")
  await expect(page.locator("[data-planora-company-desktop-table]")).toBeVisible()
  await capture("desktop-1440-companies")
})

