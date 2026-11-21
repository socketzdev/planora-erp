import { test, expect, type Page } from "@playwright/test"

async function signIn(page: Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", {name:"Entrar"}).click()
  await expect(page.getByText("Empresas cadastradas",{exact:true})).toBeVisible()
}

async function openWizard(page: Page) {
  await page.getByRole("button", {name:"Criar empresa"}).first().click()
  const wizard = page.locator("[data-company-create-wizard]")
  await expect(wizard).toBeVisible()
  return wizard
}

async function goToStep4(wizard: import("@playwright/test").Locator, name: string) {
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await expect(wizard.locator("#company-name")).toBeVisible()
  await wizard.locator("#company-name").fill(name)
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await expect(wizard.getByLabel("E-mail do primeiro proprietário")).toBeVisible()
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await expect(wizard.getByLabel("Plano da empresa")).toBeEnabled()
}

test("wizard amplo: cinco etapas, foto elegante, seleção simples e conclusão confirmada", async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await page.route("https://images.unsplash.com/**", route => route.fulfill({
    status:200, contentType:"image/svg+xml",
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#8ab99a"/></svg>',
  }))
  await signIn(page)
  const wizard = await openWizard(page)
  const bounds = await wizard.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.width).toBeGreaterThan(900)
  expect(bounds!.height).toBeGreaterThan(700)

  const illustration = wizard.locator("[data-company-product-hero] img")
  await expect(illustration).toHaveAttribute("src",/photo-1713195959066-8698d2aa817e/)
  await expect(wizard.getByRole("radio",{name:"Planora Food"})).toBeChecked()
  const future = wizard.locator("[data-company-future-products]")
  await expect(future).not.toHaveAttribute("open", "")
  await expect(wizard.getByRole("radio", {name:"Planora Food"})).toBeChecked()
  await expect.poll(() => illustration.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await future.locator("summary").click()
  await expect(future).toHaveAttribute("open", "")
  for (const product of ["Planora Serviços", "Planora Comércio", "Planora Imóveis"]) {
    await expect(future.getByText(product, {exact:true})).toBeVisible()
    await expect(wizard.getByRole("radio", {name:product})).toHaveCount(0)
  }
  await future.locator("summary").click()
  await expect(future).not.toHaveAttribute("open", "")
  await expect(wizard.getByRole("radio", {name:"Planora Food"})).toBeChecked()
  const companyName="Wizard E2E "+Date.now()
  await goToStep4(wizard,companyName)
  await expect(illustration).toHaveAttribute("src",/photo-1713195959066-8698d2aa817e/)
  await wizard.getByLabel("Plano da empresa").click()
  await page.getByRole("option",{name:/Pro/}).click()
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByRole("heading",{name:"Tudo pronto para criar?"})).toBeVisible()
  await expect(wizard.getByText(companyName)).toBeVisible()
  await expect(wizard.getByText("Pro",{exact:true})).toBeVisible()

  // Delay the genuine API response only to verify the in-flight dialog state.
  await page.route("**/api/admin/companies",async route=>{
    if (route.request().method()==="POST") await new Promise(resolve=>setTimeout(resolve,500))
    await route.continue()
  })
  await wizard.getByRole("button",{name:"Criar empresa"}).click()
  const progress=page.locator("[data-company-create-progress]")
  await expect(progress).toBeVisible()
  await expect(wizard).not.toBeVisible()
  await expect(progress.getByRole("heading",{name:"Criando sua empresa"})).toBeVisible()
  await expect(progress.getByText("Aguardando confirmação do servidor...")).toBeVisible()
  await expect(progress.getByRole("heading",{name:"Concluído!"})).toBeVisible()
  await expect(progress.getByText(companyName)).toBeVisible()
  await expect(progress.getByText("Pro",{exact:true})).toBeVisible()
  await progress.getByRole("button",{name:"Concluir"}).click()
  await expect(page.getByRole("heading",{name:"Todas as empresas"})).toBeVisible()
  await expect(page.getByRole("row",{name:new RegExp(companyName)})).toBeVisible()
})

test("wizard: convite de uso único funciona após a última etapa",async({page})=>{
  await signIn(page)
  const wizard=await openWizard(page)
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.locator("#company-name").fill("Convite E2E "+Date.now())
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.getByLabel("E-mail do primeiro proprietário").fill("novo@empresa-e2e.test")
  await wizard.getByLabel("WhatsApp do primeiro proprietário").fill("+5516999999999")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByLabel("Plano da empresa")).toBeEnabled()
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.getByRole("button",{name:"Criar empresa"}).click()
  const progress=page.locator("[data-company-create-progress]")
  await expect(progress.getByRole("heading",{name:"Concluído!"})).toBeVisible()
  await expect(progress.getByLabel("Link de acesso do proprietário")).toHaveValue(/#invite=/)
  await expect(progress.getByRole("button",{name:"Copiar convite"})).toBeVisible()
  await progress.getByRole("button",{name:"Concluir"}).click()
  await expect(progress).not.toBeVisible()
})

test("wizard mobile: 320/375/390px, barra de progresso e navegação sem overflow",async({page})=>{
  await page.setViewportSize({width:375,height:812})
  await signIn(page)
  const wizard=await openWizard(page)
  await expect(wizard.locator("[data-company-mobile-illustration]")).toBeVisible()
  await expect(wizard.locator("[data-company-selected-product]")).toBeVisible()
  await expect(wizard.getByRole("radio", {name:"Planora Food"})).toBeChecked()
  await expect(wizard.getByRole("radio")).toHaveCount(1)
  await expect(wizard.locator("[data-company-future-products]")).not.toHaveAttribute("open", "")
  for(const width of [320,375,390]){
    await page.setViewportSize({width,height:812})
    const bounds=await wizard.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.width).toBeLessThanOrEqual(width+1)
    expect(bounds!.height).toBeLessThanOrEqual(812)
    const dimensions=await wizard.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}))
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client+2)
  }
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.locator("#company-name")).toBeVisible()
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByRole("alert")).toContainText("Informe um nome")
  await wizard.locator("#company-name").fill("Empresa Mobile "+Date.now())
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByLabel("E-mail do primeiro proprietário")).toBeVisible()
  await wizard.getByRole("button",{name:/Voltar/}).click()
  await expect(wizard.locator("#company-name")).toHaveValue(/Empresa Mobile/)
  await wizard.getByRole("button",{name:"Cancelar"}).click()
  await expect(wizard).not.toBeVisible()
  await openWizard(page)
  await expect(page.locator("[data-company-create-wizard]")).toContainText("Qual é o tipo de empresa?")
  await page.locator("[data-company-create-wizard]").getByRole("button",{name:"Continuar"}).click()
  await expect(page.locator("#company-name")).toHaveValue("")
})

test("wizard mantém etapas e campos preenchidos ao voltar",async({page})=>{
  await signIn(page)
  const wizard=await openWizard(page)
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.locator("#company-name").fill("Cadastro persistente")
  await wizard.locator("#company-phone").fill("(17) 99999-9999")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.getByRole("button",{name:/Voltar/}).click()
  await expect(wizard.locator("#company-name")).toHaveValue("Cadastro persistente")
  await expect(wizard.locator("#company-phone")).toHaveValue("(17) 99999-9999")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await wizard.getByLabel("E-mail do primeiro proprietário").fill("responsavel@empresa.com")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByRole("alert")).toContainText("WhatsApp")
  await wizard.getByLabel("WhatsApp do primeiro proprietário").fill("+5516999999999")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await expect(wizard.getByLabel("Plano da empresa")).toBeEnabled()
})

test("wizard continua funcionando quando a fotografia externa está indisponível", async ({page}) => {
  await page.setViewportSize({width:1440,height:900})
  await page.route("https://images.unsplash.com/**", route => route.abort("failed"))
  await signIn(page)
  const wizard=await openWizard(page)
  await expect(wizard.locator("[data-company-product-hero] [data-company-image-fallback]")).toBeVisible()
  await expect(wizard.locator("[data-company-product-hero]").getByText("Um novo espaço para o seu negócio.")).toBeVisible()
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await wizard.locator("#company-name").fill("Restaurante sem CDN")
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await expect(wizard.getByLabel("E-mail do primeiro proprietário")).toBeVisible()
})

test("erro real de plano retorna à etapa certa e modal criando não fecha à força", async ({page}) => {
  await signIn(page)
  const wizard=await openWizard(page)
  await goToStep4(wizard,"Restaurante Plano Revogado")
  await wizard.getByRole("button", {name:"Continuar"}).click()
  await expect(wizard.getByRole("heading", {name:"Tudo pronto para criar?"})).toBeVisible()
  let completeRequest: (() => void) | undefined
  const pendingResponse=new Promise<void>(resolve => {completeRequest=resolve})
  await page.route("**/api/admin/companies",async route => {
    if(route.request().method()!=="POST") {await route.continue();return}
    await pendingResponse
    await route.fulfill({status:400,contentType:"application/json",
      body:JSON.stringify({code:"INVALID_PLAN",message:"O plano foi arquivado."})})
  })
  await wizard.getByRole("button",{name:"Criar empresa"}).click()
  const progress=page.locator("[data-company-create-progress]")
  await expect(progress.getByRole("heading",{name:"Criando sua empresa"})).toBeVisible()
  await expect(progress.getByRole("button",{name:"Fechar"})).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(progress.getByRole("heading",{name:"Criando sua empresa"})).toBeVisible()
  completeRequest?.()
  await expect(progress.getByRole("heading",{name:"Não foi possível criar a empresa"})).toBeVisible()
  await expect(progress.getByRole("alert")).toContainText("Volte à etapa de plano")
  await progress.getByRole("button",{name:"Voltar e revisar"}).click()
  await expect(wizard.getByRole("heading",{name:"Escolha o plano ideal."})).toBeVisible()
  await expect(wizard.getByLabel("Plano da empresa")).toBeEnabled()
})

test("conflito de idempotência não incentiva criar duplicata", async ({page}) => {
  await signIn(page)
  const wizard=await openWizard(page)
  await goToStep4(wizard,"Restaurante com chave conflitante")
  await wizard.getByRole("button",{name:"Continuar"}).click()
  await page.route("**/api/admin/companies",route => route.fulfill({
    status:409,contentType:"application/json",
    body:JSON.stringify({code:"IDEMPOTENCY_CONFLICT",message:"Conflito de chave idempotente."}),
  }))
  await wizard.getByRole("button",{name:"Criar empresa"}).click()
  const progress=page.locator("[data-company-create-progress]")
  await expect(progress.getByRole("heading",{name:"Não foi possível criar a empresa"})).toBeVisible()
  await expect(progress.getByRole("button",{name:"Tentar novamente"})).toHaveCount(0)
  await expect(progress.getByRole("button",{name:"Fechar e conferir empresas"})).toBeVisible()
  await progress.getByRole("button",{name:"Fechar e conferir empresas"}).click()
  await expect(progress).not.toBeVisible()
})
