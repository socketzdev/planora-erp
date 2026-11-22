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

test("Abrir painel carrega o Food real e informa falhas da API",async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await login(page)
  const name="Food owner real "+Date.now()
  await createCompany(page,name)
  await page.route("**/api/tenants/*/food/snapshot?*",route=>route.fulfill({
    status:404,contentType:"application/json",body:JSON.stringify({
      code:"NOT_FOUND",message:"Rota da API não encontrada. Atualize o backend."
    })
  }))
  await page.getByRole("button",{name:"Abrir painel"}).click()
  await expect(page).toHaveURL(/\/superadmin\/companies\/[^/]+\/painel$/)
  await expect(page.locator('[data-planora-food="true"]')).toBeVisible()
  await expect(page.locator('[data-food-page="owner"]')).toBeVisible()
  await expect(page.locator('[data-food-topbar]').getByText("Proprietário",{exact:true})).toBeVisible()
  await expect(page.getByText("Superadmin · Painel do proprietário")).toHaveCount(0)
  await expect(page.getByText("Acesso administrativo à operação real desta empresa.")).toHaveCount(0)
  await expect(page.locator('[data-company-page="panel"]')).toHaveCount(0)
  await expect(page.locator('[data-food-page="owner"]').getByRole("alert").first()).toContainText("Atualize o backend")
  await page.getByRole("button",{name:"Minha conta"}).click()
  await expect(page.locator('[data-planora-ios-tenant="true"]')).toBeVisible()
  await page.getByRole("button",{name:"Voltar ao Superadmin"}).click()
  await expect(page.locator('[data-company-page="details"]')).toBeVisible()
})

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
    await expect(page).toHaveURL(/\/superadmin\/companies\/[^/]+\/painel$/)
    const workspace=page.locator('[data-planora-food="true"]')
    const owner=workspace.locator('[data-food-page="owner"]')
    await expect(workspace).toBeVisible()
    await expect(owner).toBeVisible()
    await expect(workspace.locator('[data-food-topbar]')).toBeVisible()
    await expect(owner.locator('[data-food-owner-header]')).toBeVisible()
    await expect(page.locator('[data-company-page="panel"]')).toHaveCount(0)
    await workspace.locator('[data-food-tabbar]').getByRole("button",{name:"Mesas"}).click()
    await expect(owner.locator('[data-food-table-grid]')).toBeVisible()
    await page.reload()
    await expect(page.locator('[data-food-page="owner"]')).toBeVisible()
    await page.getByRole("button",{name:"Minha conta"}).click()
    await expect(page.locator('[data-planora-ios-tenant="true"]')).toBeVisible()
    await page.getByRole("button",{name:"Voltar ao Superadmin"}).click()
    await expect(page.locator('[data-company-page="details"]')).toBeVisible()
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

test("lista mobile oferece ações por ícones e confirma suspensão e exclusão", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const name = "Ações na lista " + Date.now()
  const headers = { Origin: new URL(page.url()).origin }
  const created = await page.request.post("/api/admin/companies", { headers, data: { name } })
  expect(created.ok()).toBeTruthy()
  const { company } = await created.json()
  const issued = await page.request.post("/api/admin/billing/subscriptions", {
    headers, data: { companyId: company.id, planCode: "core", action: "courtesy", idempotencyKey: crypto.randomUUID() },
  })
  expect(issued.ok()).toBeTruthy()
  const { subscription } = await issued.json()

  await page.goto("/superadmin/companies")
  await page.getByRole("textbox", { name: "Buscar empresas" }).fill(name)
  const card = page.locator("[data-company-mobile-row]").filter({ hasText: name })
  const tools = card.locator("[data-planora-company-mobile-actions]")
  const actions = tools.getByRole("button", { name: "Ações de " + name })
  await expect(tools.getByRole("button")).toHaveCount(3)
  for (const control of [tools.getByRole("button", { name: "Editar " + name }),
    tools.getByRole("button", { name: "Ver estrutura de " + name }), actions]) {
    await expect(control).toBeVisible()
    const bounds = await control.boundingBox()
    expect(bounds!.width).toBeGreaterThanOrEqual(44)
    expect(bounds!.height).toBeGreaterThanOrEqual(44)
    await expect(control).toHaveText("")
  }

  await actions.click()
  await page.getByRole("menuitem", { name: "Suspender licença" }).click()
  const suspend = page.getByRole("dialog", { name: "Suspender licença?" })
  await suspend.getByRole("button", { name: "Suspender licença" }).click()
  await expect(page.getByText("Licença suspensa.", { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/superadmin\/companies$/)
  const detailsPath = "/api/admin/companies/" + company.id + "/details"
  const lookup = await page.request.get(detailsPath)
  expect(lookup.ok()).toBeTruthy()
  const { details } = await lookup.json()
  expect(details.company.status).toBe("active")
  expect(details.subscription).toMatchObject({ status: "suspended", canWrite: false, planCode: "core", endsAt: subscription.endsAt })

  const deletion = page.getByRole("dialog", { name: "Excluir empresa definitivamente?" })
  const confirm = deletion.getByRole("button", { name: "Excluir definitivamente" })
  const input = deletion.getByPlaceholder("Nome exato da empresa")
  await actions.click()
  await page.getByRole("menuitem", { name: "Excluir empresa" }).click()
  await input.fill(name)
  await expect(deletion.getByText("Desative a empresa antes de excluir.")).toBeVisible()
  await expect(confirm).toBeDisabled()
  await deletion.getByRole("button", { name: "Cancelar" }).click()

  await actions.click()
  await page.getByRole("menuitem", { name: "Desativar empresa" }).click()
  await page.getByRole("dialog", { name: "Desativar empresa?" }).getByRole("button", { name: "Confirmar" }).click()
  await expect(card.getByText("Inativa", { exact: true })).toBeVisible()
  await actions.click()
  await page.getByRole("menuitem", { name: "Excluir empresa" }).click()
  await expect(input).toHaveValue("")
  for (const incorrect of [name.toLowerCase(), name + " ", "Outra empresa"]) {
    await input.fill(incorrect)
    await expect(confirm).toBeDisabled()
  }
  await input.fill(name)
  await confirm.click()
  await expect(page.getByText("Empresa excluída.", { exact: true })).toBeVisible()
  await expect(card).toHaveCount(0)
  expect((await page.request.get(detailsPath)).status()).toBe(404)
})
