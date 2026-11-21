import { test, expect, type Page } from "@playwright/test"

async function login(page: Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
}

async function createCompany(page: Page, name: string) {
  await page.goto("/superadmin/companies")
  await page.getByRole("button", { name: "Criar empresa", exact: true }).last().click()
  const wizard = page.locator("[data-company-create-wizard]")
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await wizard.locator("#company-name").fill(name)
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await wizard.getByRole("button", { name: "Continuar" }).click()
  await wizard.getByRole("button", { name: "Criar empresa" }).click()
  const progress = page.locator("[data-company-create-progress]")
  await expect(progress.getByRole("heading", { name: "Concluído!" })).toBeVisible()
  await progress.getByRole("button", { name: "Concluir" }).click()
  await page.getByRole("textbox", { name: "Buscar empresas" }).fill(name)
  const card = page.locator("[data-company-mobile-row]").filter({ hasText: name })
  await expect(card).toBeVisible()
  await card.getByRole("button", { name: "Abrir detalhes de " + name }).click()
}

for (const width of [320, 375, 390, 430]) {
  test("detalhes da empresa responsivos a " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: width <= 375 ? 667 : 844 })
    await login(page)
    const name = "Empresa responsiva " + width + " " + Date.now()
    await createCompany(page, name)

    const details = page.locator('[data-company-page="details"]')
    await expect(details).toBeVisible()
    await expect(details.getByRole("heading", { name })).toBeVisible()
    await expect(details.locator("[data-company-details-profile]")).toBeVisible()
    await expect(details.locator("[data-company-details-metrics] > div")).toHaveCount(4)

    const toolbar = details.locator("[data-company-details-toolbar]")
    const refresh = toolbar.getByRole("button", { name: "Atualizar empresa" })
    const banner = details.locator("[data-company-profile-banner]")
    const logo = details.locator("[data-company-profile-logo]")
    const editLogo = details.getByRole("button", { name: "Alterar logo da empresa" })
    const editBanner = details.getByRole("button", { name: "Alterar banner da empresa" })
    const actionButtons = details.locator("[data-company-details-actions] button")
    const metrics = details.locator("[data-company-details-metrics]")

    for (const control of [refresh, editLogo, editBanner, actionButtons.first(), actionButtons.last()]) {
      const size = await control.evaluate(el => {
        const r = el.getBoundingClientRect()
        return { width: r.width, height: r.height }
      })
      expect(size.height).toBeGreaterThanOrEqual(40)
      expect(size.width).toBeGreaterThanOrEqual(40)
    }
    expect(await banner.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(136)
    expect(await logo.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(80)

    const cols = await metrics.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)
    expect(cols).toBe(width < 360 ? 1 : 2)

    const horizontalOverflow = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth - window.innerWidth,
      main: (() => {
        const main = document.getElementById("planora-main-scroll")
        return main ? main.scrollWidth - main.clientWidth : 0
      })(),
    }))
    expect(horizontalOverflow.document).toBeLessThanOrEqual(1)
    expect(horizontalOverflow.main).toBeLessThanOrEqual(1)

    await details.getByRole("button", { name: "Ações da empresa" }).click()
    await expect(page.getByRole("menuitem", { name: "Desativar empresa" })).toBeVisible()
    await page.keyboard.press("Escape")
    await details.locator("[data-company-activity]").scrollIntoViewIfNeeded()
    await expect(details.locator("[data-company-activity]")).toBeVisible()
    await expect(details.getByRole("button", { name: "Atualizar histórico" })).toBeVisible()

    await details.getByRole("button", { name: "Abrir painel" }).click()
    const panel = page.locator('[data-company-page="panel"]')
    await expect(panel).toBeVisible()
    await expect(panel.locator("#company-admin-timezone")).toBeVisible()
    const inputSize = await panel.locator("#company-admin-timezone")
      .evaluate(el => parseFloat(getComputedStyle(el).fontSize))
    expect(inputSize).toBeGreaterThanOrEqual(16)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(1)
  })
}

test("menu mobile exclui somente a empresa desativada com nome exato", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 667 })
  await login(page)
  const name = "Exclusão de teste " + Date.now()
  const headers = { Origin: new URL(page.url()).origin }
  const response = await page.request.post("/api/admin/companies", { headers, data: { name } })
  expect(response.ok()).toBeTruthy()
  const { company } = await response.json()
  const detailsUrl = "/superadmin/companies/" + company.id
  await page.goto(detailsUrl)
  const actions = page.getByRole("button", { name: "Ações da empresa" })
  await actions.click()
  await page.getByRole("menuitem", { name: "Desativar empresa" }).click()
  await page.getByRole("dialog", { name: "Desativar empresa?" }).getByRole("button", { name: "Confirmar" }).click()
  await actions.click()
  await expect(page.getByRole("menuitem", { name: "Ativar empresa", exact: true })).toBeVisible()
  await page.getByRole("menuitem", { name: "Excluir empresa" }).click()
  const dialog = page.getByRole("dialog", { name: "Excluir empresa definitivamente?" })
  const confirm = dialog.getByRole("button", { name: "Excluir definitivamente" })
  const input = dialog.getByPlaceholder("Nome exato da empresa")
  await input.fill(name + " ")
  await expect(confirm).toBeDisabled()
  await input.fill(name)
  await expect(confirm).toBeEnabled()
  await confirm.click()
  await expect(page).toHaveURL(/\/superadmin\/companies$/)
  await expect(dialog).toBeHidden()
  const lookup = await page.request.get("/api/admin/companies/" + company.id + "/details")
  expect(lookup.status()).toBe(404)
})
