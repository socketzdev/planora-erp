import { test, expect, type Page } from "@playwright/test"

async function signIn(page: Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
}

test("iPhone mobile login, selected tab and navigation sheet use the same visual system", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 844 })
  await page.goto("/")
  const brand = page.locator("[data-planora-ios-login-brand]")
  await expect(brand).toBeHidden()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(brand).toBeVisible()
  const methods = page.locator("[data-planora-login-methods]")
  await expect(methods.getByRole("button", { name: "E-mail e senha" })).toHaveCSS("background-color", "rgb(255, 255, 255)")
  await expect(methods.getByRole("button", { name: "WhatsApp" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await signIn(page)
  const tabs = page.getByRole("navigation", { name: "Navegação principal do celular" })
  const selectedTab = tabs.getByRole("button", { name: "Início" })
  await expect(selectedTab).toHaveAttribute("aria-current", "page")
  await expect(selectedTab).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await tabs.getByRole("button", { name: "Mais seções" }).click()
  const sheet = page.locator('[data-sidebar="sidebar"][data-mobile="true"]')
  await expect(sheet).toBeVisible()
  await expect.poll(async () => {
    const box = await sheet.boundingBox()
    return box && Math.round(box.y + box.height)
  }).toBe(844)
  await expect(sheet).toHaveCSS("border-top-left-radius", "32px")
  await expect(sheet).toHaveCSS("width", "390px")
  await sheet.getByRole("button", { name: "Fechar menu" }).click()
  await expect(sheet).toBeHidden()
})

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
    await expect(page.locator("[data-planora-company-mobile-list]")).toHaveCSS("display", "grid")
    await expect(page.locator("[data-planora-company-desktop-table]")).toBeHidden()
    await expect(page.getByRole("link", { name: "Exportar empresas em CSV" })).toBeVisible()
    const search = page.getByRole("textbox", { name: "Buscar empresas" })
    await search.focus()
    const tabbar = page.locator("[data-planora-ios-tabbar]")
    await expect(tabbar).toHaveCSS("opacity", "0")
    await expect(tabbar).toHaveCSS("visibility", "hidden")
    await expect(tabbar).toBeHidden()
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
  await card.getByRole("button", { name: "Editar " + name }).click()
  const profileEditor = page.locator("[data-company-edit-profile]")
  await expect(profileEditor).toBeVisible()
  const profileDimensions = await profileEditor.evaluate(element => ({
    width: element.getBoundingClientRect().width,
    height: element.getBoundingClientRect().height,
  }))
  expect(profileDimensions.width).toBeLessThanOrEqual(390)
  expect(profileDimensions.height).toBeLessThanOrEqual(844)
  await expect(profileEditor.locator("[data-company-profile-preview]")).toBeVisible()
  await expect(profileEditor.getByRole("button", {name:"Salvar alterações"})).toBeVisible()
  await profileEditor.getByRole("button", {name:"Cancelar"}).click()
  await expect(profileEditor).toBeHidden()
  await card.getByRole("button", { name: "Ver estrutura de " + name }).click()
  const structure = page.getByRole("dialog", { name: "Estrutura da empresa" })
  await expect(structure).toBeVisible()
  await structure.getByRole("button", { name: "Concluir" }).click()
  await card.getByRole("button", { name: "Ações de " + name }).click()
  await page.getByRole("menuitem", { name: "Desativar empresa" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click()
  await expect(card.getByText("Inativa", { exact: true })).toBeVisible()
  const mobileRowTrigger = card.getByRole("button", { name: "Abrir detalhes de " + name })
  const mobileRowSize = await mobileRowTrigger.evaluate(node => {
    const rect = node.getBoundingClientRect()
    return { width: rect.width, height: rect.height }
  })
  expect(mobileRowSize.height).toBeGreaterThanOrEqual(44)
  expect(mobileRowSize.width).toBeGreaterThanOrEqual(180)
  // A área de metadados do card também deve abrir detalhes, não só o nome.
  const metadata = card.getByText("Estrutura preparada")
  await metadata.scrollIntoViewIfNeeded()
  const metadataBox = (await metadata.boundingBox())!
  const cardBox = (await card.boundingBox())!
  await card.click({ position: {
    x: metadataBox.x - cardBox.x + metadataBox.width / 2,
    y: metadataBox.y - cardBox.y + metadataBox.height / 2,
  } })
  await expect(page.getByRole("heading", { name })).toBeVisible()
  await expect(page).toHaveURL(/\/superadmin\/companies\/[a-f0-9-]{36}$/)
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



for (const width of [320, 375, 390, 430, 767]) {
  test("iOS responsive "+width+"px: header and every Superadmin section fit without horizontal scrolling", async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 })
    await signIn(page)
    const destinations = [
      ["/superadmin", '[data-planora-ui="efferd-dashboard-3-white"]'],
      ["/superadmin/companies", '[data-planora-company-directory]'],
      ["/superadmin/reports", '[data-planora-reports]'],
      ["/superadmin/financeiro", '[aria-labelledby="billing-title"]'],
      ["/superadmin/security", '[aria-label="Segurança da conta"]'],
      ["/superadmin/integrations", '[data-planora-integrations]'],
      ["/superadmin/team", '[data-planora-platform-team]'],
    ] as const

    for (const [route, selector] of destinations) {
      await page.goto(route)
      await expect(page.locator(selector)).toBeVisible()

      const sizes = await page.evaluate(() => {
        const main = document.getElementById("planora-main-scroll")
        const header = document.querySelector('[data-planora-ios-header]')
        const actions = header?.querySelector('[data-planora-header-actions]')
        const title = header?.querySelector('[data-planora-header-title]')
        return {
          viewport: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          mainWidth: main?.clientWidth ?? 0,
          mainScrollWidth: main?.scrollWidth ?? 0,
          headerWidth: header?.getBoundingClientRect().width ?? 0,
          headerActionsRight: actions?.getBoundingClientRect().right ?? 0,
          titleRight: title?.getBoundingClientRect().right ?? 0,
          actionsLeft: actions?.getBoundingClientRect().left ?? 0,
        }
      })
      expect(sizes.viewport).toBe(width)
      expect(sizes.documentWidth, route + " document overflow").toBeLessThanOrEqual(width + 1)
      expect(sizes.mainScrollWidth, route + " scroll container overflow").toBeLessThanOrEqual(sizes.mainWidth + 1)
      expect(sizes.titleRight, route + " header actions overlap title").toBeLessThanOrEqual(sizes.actionsLeft + 1)
      expect(sizes.headerActionsRight, route + " header actions outside viewport").toBeLessThanOrEqual(width + 1)

      if (width === 390 && route === "/superadmin/security") {
        await testInfo.attach("iphone-390-responsive-security-header.png", {
          body: await page.screenshot({ animations: "disabled", fullPage: false }),
          contentType: "image/png",
        })
      }
    }
  })
}

test("iPhone 390px: notifications and refresh share the same white glass circle", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  const bell = page.locator("[data-planora-notification-bell]")
  const refresh = page.getByRole("button", { name: "Atualizar dados" })
  await expect(bell).toBeVisible()
  await expect(refresh).toBeVisible()

  const appearance = await Promise.all([bell, refresh].map(el => el.evaluate(node => {
    const css = getComputedStyle(node)
    const rect = node.getBoundingClientRect()
    return {
      background: css.backgroundImage,
      color: css.backgroundColor,
      radius: Number.parseFloat(css.borderRadius),
      width: rect.width,
      height: rect.height,
    }
  })))
  expect(appearance[0].background).not.toBe("none")
  expect(appearance[0].background).toBe(appearance[1].background)
  for (const item of appearance) {
    expect(item.width).toBeGreaterThanOrEqual(44)
    expect(item.height).toBeGreaterThanOrEqual(44)
    expect(item.radius).toBeGreaterThanOrEqual(20)
  }
  await testInfo.attach("iphone-390-bell-and-refresh.png", {
    body: await page.screenshot({ animations: "disabled", fullPage: false }),
    contentType: "image/png",
  })
  await bell.click()
  await expect(page.locator("[data-planora-notifications]")).toBeVisible()
})

test("iPhone 320px: tenant account header wraps actions into reachable rows", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-team-member@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  const tenant = page.locator("[data-planora-ios-tenant]")
  await expect(tenant).toBeVisible()
  const header = tenant.locator(":scope > header")
  const security = header.getByRole("button", { name: "Minha segurança" })
  const logout = header.getByRole("button", { name: "Sair" })
  await expect(security).toBeVisible()
  await expect(logout).toBeVisible()
  const measurements = await header.evaluate(node => {
    const buttons = Array.from(node.querySelectorAll("button")).map(el => {
      const rect = el.getBoundingClientRect()
      return { left: rect.left, right: rect.right, width: rect.width, height: rect.height }
    })
    return { scroll: node.scrollWidth, width: node.clientWidth, buttons }
  })
  expect(measurements.scroll).toBeLessThanOrEqual(measurements.width + 1)
  expect(measurements.buttons).toHaveLength(2)
  for (const b of measurements.buttons) {
    expect(b.width).toBeGreaterThanOrEqual(44)
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.left).toBeGreaterThanOrEqual(-1)
    expect(b.right).toBeLessThanOrEqual(321)
  }
})


test("iOS native grouped cards and symbol-first tabs in Companies and Security", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto("/superadmin/companies")
  const companies = page.locator('[data-planora-ios-page="companies"]')
  await expect(companies).toBeVisible()
  await expect(page.locator("#planora-main-scroll")).toHaveCSS("background-color", "rgb(242, 242, 247)")
  await expect(companies.locator('[data-slot="card"]').first()).toHaveCSS("border-radius", "22px")

  const tabs = page.getByRole("navigation", { name: "Navegação principal do celular" })
  await expect(tabs.locator('button[aria-current="page"] [data-ios-tab-icon]')).toHaveCSS("background-image", /linear-gradient/)
  const icons = tabs.locator("[data-ios-tab-icon]")
  await expect(icons).toHaveCount(5)
  await expect(tabs.getByRole("button", { name: "Empresas" })).toHaveAttribute("aria-current", "page")
  await testInfo.attach("ios-native-company-grouped.png", {
    body: await page.screenshot({ animations: "disabled", fullPage: false }),
    contentType: "image/png",
  })

  await page.goto("/superadmin/security")
  const security = page.locator('[data-planora-ios-page="security"]')
  await expect(security).toBeVisible()
  const settings = security.getByRole("navigation", { name: "Navegação das configurações de segurança" })
  await expect(settings).toBeVisible()
  await expect(settings).toHaveCSS("border-radius", "21px")
  const settingsRow = settings.getByRole("link").first()
  const size = await settingsRow.evaluate(el => ({
    height: el.getBoundingClientRect().height,
    background: getComputedStyle(el).backgroundColor,
  }))
  expect(size.height).toBeGreaterThanOrEqual(55)
  expect(size.background).toBe("rgba(0, 0, 0, 0)")
  await testInfo.attach("ios-native-security-grouped.png", {
    body: await page.screenshot({ animations: "disabled", fullPage: false }),
    contentType: "image/png",
  })
})

test("iOS company creation wizard opens as a full-width bottom sheet, never a desktop modal", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.goto("/superadmin/companies")
  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  const wizard = page.locator('[data-planora-ios-dialog][data-company-create-wizard]')
  await expect(wizard).toBeVisible()
  const rect = await wizard.evaluate(node => {
    const box = node.getBoundingClientRect()
    return { left: box.left, right: box.right, bottom: box.bottom, top: box.top, radius: getComputedStyle(node).borderTopLeftRadius }
  })
  expect(rect.left).toBeGreaterThanOrEqual(-1)
  expect(rect.right).toBeLessThanOrEqual(391)
  expect(rect.right - rect.left).toBeGreaterThanOrEqual(389)
  expect(rect.bottom).toBeGreaterThanOrEqual(843)
  expect(rect.bottom).toBeLessThanOrEqual(845)
  expect(Number.parseFloat(rect.radius)).toBeGreaterThanOrEqual(27)
  await testInfo.attach("ios-company-create-bottom-sheet.png", {
    body: await page.screenshot({ animations: "disabled", fullPage: false }),
    contentType: "image/png",
  })
  await page.keyboard.press("Escape")
  await expect(wizard).not.toBeVisible()
})

test("iOS notifications read as a full-screen inbox with segmented navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.locator("[data-planora-notification-bell]").click()
  const inbox = page.locator("[data-planora-notifications]")
  await expect(inbox).toBeVisible()
  await expect(inbox).toHaveCSS("background-color", "rgb(242, 242, 247)")
  const segments = inbox.getByRole("tablist")
  await expect(segments).toBeVisible()
  await expect(segments.getByRole("tab")).toHaveCount(4)
  await expect(segments).toHaveCSS("border-radius", "13px")
  await inbox.locator(":scope > button").click()
  await expect(inbox).not.toBeVisible()
})


test("iPhone mobile uses Apple system type on every app layer, desktop keeps original font", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await expect(page.getByLabel("E-mail")).toBeVisible()

  const loginFonts = await page.evaluate(() => {
    const login = document.querySelector("[data-planora-ios-login]")
    const input = document.querySelector('input[type="email"]') ?? document.querySelector("input")
    return {
      variable: getComputedStyle(document.documentElement).getPropertyValue("--planora-ios-font").trim(),
      body: getComputedStyle(document.body).fontFamily,
      login: login ? getComputedStyle(login).fontFamily : "",
      input: input ? getComputedStyle(input).fontFamily : "",
    }
  })
  expect(loginFonts.variable).toContain("-apple-system")
  for (const key of ["body", "login", "input"] as const) {
    expect(loginFonts[key], key).toContain("-apple-system")
  }

  await signIn(page)
  const shellFonts = await page.evaluate(() => {
    const header = document.querySelector("[data-planora-ios-header]")
    const title = document.querySelector("[data-planora-header-title]")
    const tabs = document.querySelector("[data-planora-ios-tabbar]")
    return [header, title, tabs].map(el => el ? getComputedStyle(el).fontFamily : "")
  })
  expect(shellFonts).toHaveLength(3)
  expect(shellFonts.every(font => font.includes("-apple-system"))).toBe(true)

  await page.locator("[data-planora-notification-bell]").click()
  const notifications = page.locator("[data-planora-notifications]")
  await expect(notifications).toBeVisible()
  expect(await notifications.evaluate(el => getComputedStyle(el).fontFamily)).toContain("-apple-system")
  await notifications.locator(":scope > button").click()

  await page.goto("/superadmin/companies")
  await page.getByRole("combobox", { name: "Filtrar por status" }).click()
  const popover = page.locator('[data-slot="select-content"]')
  await expect(popover).toBeVisible()
  expect(await popover.evaluate(el => getComputedStyle(el).fontFamily)).toContain("-apple-system")
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  const wizard = page.locator("[data-company-create-wizard]")
  await expect(wizard).toBeVisible()
  expect(await wizard.evaluate(el => getComputedStyle(el).fontFamily)).toContain("-apple-system")
  await page.keyboard.press("Escape")

  await page.setViewportSize({ width: 1024, height: 900 })
  const desktopVariable = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--planora-ios-font").trim()
  )
  expect(desktopVariable).toBe("")
  await expect(page.locator("[data-planora-ios-tabbar]")).toBeHidden()
})


for (const width of [320, 390, 767, 1024, 1440]) {
  test("company management keeps its compact toolbar readable at "+width+"px", async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 })
    await signIn(page)
    await page.goto("/superadmin/companies")
    const companies = page.locator('[data-planora-ios-page="companies"]')
    const toolbar = companies.locator("[data-planora-company-toolbar]")
    await expect(toolbar).toBeVisible()
    await expect(companies.getByRole("heading", { name: "Todas as empresas" })).toBeVisible()
    await expect(companies.locator("[data-planora-company-count]")).toBeVisible()

    const search = companies.getByRole("textbox", { name: "Buscar empresas" })
    const filter = companies.getByRole("combobox", { name: "Filtrar por status" })
    const exportCsv = companies.getByRole("link", { name: "Exportar empresas em CSV" })
    const refresh = companies.getByRole("button", { name: "Atualizar empresas" })
    for (const control of [search, filter, exportCsv, refresh]) await expect(control).toBeVisible()

    const layout = await toolbar.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return {
        width: el.clientWidth,
        scroll: el.scrollWidth,
        left: rect.left,
        right: rect.right,
        viewport: document.documentElement.scrollWidth,
      }
    })
    expect(layout.left).toBeGreaterThanOrEqual(-1)
    expect(layout.right).toBeLessThanOrEqual(width + 1)
    expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1)
    expect(layout.viewport).toBeLessThanOrEqual(width + 1)
    await expect(companies.getByRole("navigation", { name: "Paginação de empresas" })).toBeVisible()

    if (width < 768) {
      await expect(companies.locator("[data-planora-company-mobile-list]")).toHaveCSS("display", "grid")
      await expect(companies.locator("[data-planora-company-desktop-table]")).toBeHidden()
      const sizes = await Promise.all([search, filter, exportCsv, refresh].map(control =>
        control.evaluate(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height }))
      ))
      for (const size of sizes) {
        expect(size.height).toBeGreaterThanOrEqual(44)
        expect(size.width).toBeGreaterThanOrEqual(44)
      }
    } else {
      await expect(companies.locator("[data-planora-company-desktop-table]")).toBeVisible()
      await expect(companies.locator("[data-planora-company-mobile-list]")).toBeHidden()
      await expect(companies.getByRole("columnheader", { name: "Ações" })).toBeVisible()
    }

    if (width === 390 || width === 1440) {
      await testInfo.attach("companies-refined-"+width+"px.png", {
        body: await page.screenshot({ animations: "disabled", fullPage: false }),
        contentType: "image/png",
      })
    }

    await filter.click()
    await page.getByRole("option", { name: "Ativas", exact: true }).click()
    await expect(filter).toContainText("Ativas")
    await search.fill("Pizzaria")
    await expect(exportCsv).toHaveAttribute("href", /search=Pizzaria.*status=active/)
  })
}


for (const width of [320, 375, 390, 430, 767, 1024, 1440]) {
  test("companies screenshot redesign is responsive at "+width+"px", async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 })
    await signIn(page)
    const response = await page.request.get("/api/admin/overview")
    expect(response.ok()).toBe(true)
    const { summary } = await response.json() as { summary: {
      totalCompanies: number
      activeCompanies: number
      inactiveCompanies: number
      notConfiguredCompanies: number
    } }

    await page.goto("/superadmin/companies")
    const screen = page.locator('[data-planora-ios-page="companies"]')
    const metrics = screen.locator('[data-planora-company-metrics]')
    await expect(metrics).toBeVisible()
    await expect(metrics.locator('[data-planora-company-stat]')).toHaveCount(4)
    const expected = [
      ["total", summary.totalCompanies],
      ["active", summary.activeCompanies],
      ["inactive", summary.inactiveCompanies],
      ["ready", Math.max(0, summary.totalCompanies - summary.notConfiguredCompanies)],
    ] as const
    const format = new Intl.NumberFormat("pt-BR")
    for (const [key, value] of expected) {
      await expect(metrics.locator('[data-planora-company-stat="'+key+'"] p').last())
        .toHaveText(format.format(value))
    }

    const widthData = await screen.evaluate(el => ({
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      screenWidth: el.clientWidth,
      screenScrollWidth: el.scrollWidth,
    }))
    expect(widthData.documentWidth, "document overflow").toBeLessThanOrEqual(width + 1)
    expect(widthData.screenScrollWidth, "company page overflow").toBeLessThanOrEqual(widthData.screenWidth + 1)
    await expect(screen.locator('[data-planora-company-directory]')).toBeVisible()
    await expect(screen.locator('[data-planora-company-toolbar]')).toBeVisible()

    if (width < 768) {
      await expect(screen.locator('[data-planora-company-mobile-list]')).toHaveCSS("display", "grid")
      await expect(screen.locator('[data-planora-company-desktop-table]')).toBeHidden()
    } else {
      await expect(screen.locator('[data-planora-company-desktop-table]')).toBeVisible()
      await expect(screen.locator('[data-planora-company-mobile-list]')).toBeHidden()
      await expect(screen.getByRole("columnheader", { name: "Ações" })).toBeVisible()
    }

    if (width === 390 || width === 1440) {
      await testInfo.attach("companies-screenshot-rebuild-"+width+".png", {
        body: await page.screenshot({ animations: "disabled", fullPage: false }),
        contentType: "image/png",
      })
    }
  })
}


for (const width of [390, 1024, 1440]) {
  test("company KPI card follows Financeiro at desktop while iPhone layout remains unchanged, "+width+"px", async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await signIn(page)
    await page.goto("/superadmin/companies")
    const metric = page.locator('[data-planora-company-stat="total"]')
    await expect(metric).toBeVisible()
    const appearance = await metric.evaluate(el => {
      const icon = el.querySelector("span")
      const text = el.querySelector("div")
      const label = text?.querySelector("p")
      const value = label?.nextElementSibling
      return {
        radius: getComputedStyle(el).borderTopLeftRadius,
        shadow: getComputedStyle(el).boxShadow,
        iconOrder: icon ? getComputedStyle(icon).order : "",
        iconSize: icon ? getComputedStyle(icon).width : "",
        iconRight: icon?.getBoundingClientRect().right ?? 0,
        textOrder: text ? getComputedStyle(text).order : "",
        textLeft: text?.getBoundingClientRect().left ?? 0,
        valueFontSize: value ? getComputedStyle(value).fontSize : "",
      }
    })
    if (width >= 768) {
      await page.goto("/superadmin/financeiro")
      const billingCard = page.locator('[data-planora-ios-kpis] [data-slot="card"]')
        .filter({ hasText: "Empresas cadastradas" })
      await expect(billingCard.locator("p")).toHaveCount(2)
      const reference = await billingCard.evaluate(card => ({
        radius: getComputedStyle(card).borderTopLeftRadius,
        shadow: getComputedStyle(card).boxShadow,
        iconSize: getComputedStyle(card.querySelector("span")!).width,
        valueFontSize: getComputedStyle(card.querySelectorAll("p")[1]).fontSize,
      }))
      expect(appearance).toMatchObject(reference)
      expect(appearance.iconOrder).toBe("2")
      expect(appearance.textOrder).toBe("1")
    } else {
      expect(appearance.iconOrder).toBe("0")
      expect(appearance.iconSize).toBe("36px")
      expect(appearance.iconRight).toBeLessThanOrEqual(appearance.textLeft + 1)
    }
  })
}
