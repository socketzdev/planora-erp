import { test, expect, devices, request as contexts, type APIRequestContext, type Page } from "@playwright/test"
import { randomUUID as uuid } from "node:crypto"

const origin = "http://127.0.0.1:5173"
const headers = { Origin: origin }
const password = "Review-Strong-Password-2026!"

async function fixture(admin: APIRequestContext, waiter: APIRequestContext, ownerPage?: APIRequestContext) {
  async function post(request: APIRequestContext, path: string, data: object, expected: number) {
    const response = await request.post(path, { headers, data })
    expect(response.status(), await response.text()).toBe(expected)
    return response.json()
  }
  await post(admin, "/api/auth/login", {
    email: "playwright-admin@example.test", password: "playwright-admin-password-123!",
  }, 200)
  const { company } = await post(admin, "/api/admin/companies", {
    name: "Restaurante QA " + uuid().slice(0, 8), idempotencyKey: uuid(), planCode: "core",
  }, 201)
  async function invite(request: APIRequestContext, role: string) {
    const email = "qa-" + uuid() + "@example.test"
    const { invitation } = await post(admin, "/api/admin/companies/" + company.id + "/team", { email, role }, 201)
    await post(request, "/api/team/invitations/accept", { token: invitation.token, password }, 201)
    const { user } = await post(request, "/api/auth/login", { email, password }, 200)
    return user
  }
  const owner = ownerPage ?? await contexts.newContext({ baseURL: origin })
  await invite(owner, "owner")
  await invite(waiter, "waiter")
  const base = "/api/tenants/" + company.id + "/food"
  const { category } = await post(owner, base + "/categories", { name: "Cardápio QA", idempotencyKey: uuid() }, 201)
  const { product } = await post(owner, base + "/products", { name: "Prato QA", priceCents: 2000, categoryId: category.id, idempotencyKey: uuid() }, 201)
  const tables = []
  for (const number of [1, 2, 3, 4]) {
    const { table } = await post(owner, base + "/tables", { number, idempotencyKey: uuid() }, 201)
    tables.push(table)
  }
  async function open(tableId: string, guestName: string) {
    return post(owner, base + "/checks", { checkId: uuid(), tableId, guestName, idempotencyKey: uuid() }, 201)
  }
  function order(checkId: string) {
    return post(waiter, base + "/orders", {
      idempotencyKey: uuid(), channel: "table", checkId, confirmed: true,
      items: [{ productId: product.id, quantity: 1 }],
    }, 201)
  }
  return { owner, base, tables, open, order, product, category, invite, post }
}

test("pizzas P/M/G/GG/EGG têm preços próprios, notas e pedido imprimível no celular",async({request,page})=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    await page.setViewportSize({width:390,height:844})
    await page.goto("/")
    const bar=page.getByRole("navigation",{name:"Seções do Food"})
    await bar.getByRole("button",{name:"Mais"}).click()
    await page.getByRole("dialog",{name:"Mais",exact:true}).getByRole("button",{name:"Cardápio"}).click()
    await page.getByRole("button",{name:"Novo produto"}).click()
    const sheet=page.getByRole("dialog",{name:"Novo produto",exact:true})
    await sheet.getByRole("textbox",{name:"Nome"}).fill("Pizza Portuguesa")
    await sheet.getByRole("button",{name:"Ativar"}).click()
    await expect(sheet.locator("[data-food-product-sizes]")).toBeVisible()
    const prices=[["P","24,90"],["M","34,90"],["G","44,90"],["GG","54,90"],["EGG","64,90"]] as const
    for(const [size,price] of prices){
      await sheet.getByRole("textbox",{name:"Preço tamanho "+size,exact:true}).fill(price)
    }
    await sheet.getByRole("button",{name:"Salvar produto"}).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByRole("paragraph").filter({hasText:"Pizza Portuguesa · EGG"})).toBeVisible()
    await bar.getByRole("button",{name:"Mesas",exact:true}).click()
    const {check}=await food.open(food.tables[0].id,"Cliente pizzas")
    await page.getByRole("button",{name:"Atualizar",exact:true}).click()
    await page.getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    const details=page.locator("[data-food-table-order-sheet]")
    await details.getByRole("button",{name:"Adicionar pedido"}).click()
    const group=details.locator("[data-food-pizza-size-group]").filter({hasText:"Pizza Portuguesa"})
    await expect(group).toHaveCount(1)
    await expect(group.locator("[data-food-pizza-size]")).toHaveCount(5)
    await group.getByRole("button",{name:"Adicionar Pizza Portuguesa tamanho G",exact:true}).click()
    await group.getByRole("textbox",{name:"Observação de Pizza Portuguesa tamanho G"}).fill("Sem cebola")
    await group.getByRole("button",{name:"Adicionar Pizza Portuguesa tamanho EGG"}).click()
    await group.getByRole("textbox",{name:"Observação de Pizza Portuguesa tamanho EGG"}).fill("Borda recheada")
    await expect(details.locator("[data-food-order-cart]")).toContainText("Pizza Portuguesa · G")
    await expect(details.locator("[data-food-order-cart]")).toContainText("Pizza Portuguesa · EGG")
    await details.getByRole("button",{name:"Revisar pedido"}).click()
    await expect(details.locator("[data-food-table-order-review]")).toContainText("Sem cebola")
    await expect(details.locator("[data-food-table-order-review]")).toContainText("Borda recheada")
    await expect(details.locator("[data-food-order-review-total]")).toHaveText("R$ 109,80")
    await details.getByRole("button",{name:"Confirmar pedido"}).click()
    await expect(details.locator("[data-food-order-success]")).toBeVisible()
    const response=await food.owner.get(food.base+"/checks/"+check.id)
    expect(response.status()).toBe(200)
    const history=await response.json()
    expect(history.orders[0].items.map((item:{name:string})=>item.name)).toEqual([
      "Pizza Portuguesa · G","Pizza Portuguesa · EGG",
    ])
  }finally{await food.owner.dispose();await waiter.dispose()}
})

test("o garçom mantém rascunhos separados por comanda", async ({ request, page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixtureData = await fixture(request, page.request)
  try {
    await fixtureData.open(fixtureData.tables[0].id, "Mesa primeira")
    await fixtureData.open(fixtureData.tables[1].id, "Mesa segunda")
    await page.goto("/")
    await page.getByRole("button", { name: /Mesa 1/ }).click()
    await page.getByRole("button", { name: "Adicionar Prato QA" }).click()
    const note = page.getByRole("textbox", { name: "Observação de Prato QA" })
    await note.fill("Sem cebola")
    await note.blur()
    await page.getByRole("button", { name: "Fechar painel da mesa" }).click()
    await page.getByRole("button", { name: /Mesa 2/ }).click()
    await expect(page.getByRole("button", { name: "Finalizar pedido" })).toBeDisabled()
    await page.getByRole("button", { name: "Fechar painel da mesa" }).click()
    await page.getByRole("button", { name: /Mesa 1/ }).click()
    await page.getByRole("button", { name: "Finalizar pedido" }).click()
    const review = page.getByRole("dialog", { name: "Conferir antes de enviar" })
    await expect(review).toContainText("Mesa primeira")
    await expect(review).toContainText("1× Prato QA")
    await expect(review).toContainText("Sem cebola")
    await review.getByRole("checkbox").check()
    await review.getByRole("button", { name: "Confirmar envio" }).click()
    await expect(review).toBeHidden()
    await page.getByRole("button", { name: /Mesa 1/ }).click()
    await page.getByRole("button", { name: "Ações da comanda do garçom" }).click()
    await page.getByRole("menuitem", { name: "Consultar pedidos" }).click()
    const history = page.getByRole("region", { name: "Histórico da comanda" })
    await expect(history).toContainText("Sem cebola")
    await history.getByRole("combobox", { name: "Mesa de destino" }).click()
    await page.getByRole("option", { name: "Mesa 3", exact: true }).click()
    await history.getByRole("button", { name: "Transferir", exact: true }).click()
    await expect.poll(async () => {
      const response = await fixtureData.owner.get(fixtureData.base + "/snapshot")
      const { snapshot } = await response.json()
      return snapshot.tables.find((table: {number:number}) => table.number === 3).guestName
    }).toBe("Mesa primeira")
  } finally { await fixtureData.owner.dispose() }
})

test("o garçom recupera um conflito offline sem travar outras mesas", async ({ request, page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const fixtureData = await fixture(request, page.request)
  try {
    await page.goto("/")
    await expect(page.getByRole("button", { name: /Mesa 4/ })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => Boolean(localStorage.getItem("planora-food-offline-scope-v1")))).toBe(true)
    await context.setOffline(true)
    await expect(page.getByText("Modo offline · dados locais")).toBeVisible()
    for (const number of [3, 4]) {
      await page.getByRole("button", { name: new RegExp("Mesa " + number) }).click()
      await page.getByRole("textbox", { name: "Nome do cliente" }).fill("Cliente teste " + number)
      await page.getByRole("button", { name: "Abrir comanda", exact: true }).click()
      await expect(page.getByText((number-2) + " pendente(s)", { exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Fechar painel da mesa" }).click()
    }
    await fixtureData.open(fixtureData.tables[2].id, "Cliente atendido no caixa")
    await context.setOffline(false)
    await expect(page.getByText("Conectado ao restaurante")).toBeVisible()
    await page.getByRole("button", { name: /Pendentes/ }).click()
    await page.getByRole("button", { name: "Sincronizar agora" }).click()
    await expect(page.getByText("1 enviado(s). Revise 1 conflito(s) nos pendentes.")).toBeVisible()
    await expect(page.getByText("Em revisão", { exact: true })).toBeVisible()
    await expect(page.getByText("A mesa já tem uma comanda aberta.")).toBeVisible()
    const response = await fixtureData.owner.get(fixtureData.base + "/snapshot")
    const { snapshot } = await response.json()
    expect(snapshot.tables.find((table: {number:number}) => table.number === 3).guestName).toBe("Cliente atendido no caixa")
    expect(snapshot.tables.find((table: {number:number}) => table.number === 4).guestName).toBe("Cliente teste 4")
    await page.getByRole("button", { name: "Descartar rascunho" }).click()
    const dialog = page.getByRole("dialog", { name: "Descartar rascunho local?" })
    await dialog.getByRole("button", { name: "Descartar", exact: true }).click()
    await expect(page.getByText("0 comando(s) aguardando confirmação do servidor.")).toBeVisible()
  } finally { await fixtureData.owner.dispose() }
})

test("a comanda abre o diálogo do sistema uma vez e registra confirmação de papel", async ({ request, page }) => {
  const waiter = await contexts.newContext({ baseURL: origin })
  try {
    const fixtureData = await fixture(request, waiter, page.request)
    const { check } = await fixtureData.open(fixtureData.tables[0].id, "Cliente da impressão")
    await fixtureData.order(check.id)
    await page.addInitScript(() => {
      const count = { calls: 0 }
      Object.defineProperty(window, "print", { value: () => { count.calls++ } })
      Object.defineProperty(window, "reviewPrintCount", { get: () => count.calls })
    })
    await page.goto("/")
    await page.getByRole("button", { name: "Impressão", exact: true }).click()
    await page.getByRole("button", { name: "Imprimir", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Conferir comanda" })
    await expect(dialog.getByRole("button", { name: "Saiu no papel" })).toBeDisabled()
    await dialog.getByRole("button", { name: "Abrir impressão do sistema" }).click()
    await expect(dialog.getByRole("button", { name: "Abrir impressão do sistema" })).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "reviewPrintCount"))).toBe(1)
    await dialog.getByRole("button", { name: "Saiu no papel" }).click()
    await expect(page.getByText("Confirmada", { exact: true })).toBeVisible()
    await expect(dialog).toBeHidden()
  } finally { await waiter.dispose() }
})


test("o garçom corrige um pedido offline e reenvia somente aquele pedido", async ({ request, page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { owner, base, tables, open, product, category } = await fixture(request, page.request)
  try {
    const { check } = await open(tables[0].id, "Cliente da primeira mesa")
    await open(tables[1].id, "Cliente da segunda mesa")
    const stock = await owner.post(base + "/inventory/items", { headers, data: {
      name: "Ingrediente QA", unit: "un", minimumQuantity: 1, idempotencyKey: uuid(),
    } })
    expect(stock.status(), await stock.text()).toBe(201)
    const { item: stockItem } = await stock.json()
    async function adjust(delta: number) {
      const response = await owner.post(base + "/inventory/items/" + stockItem.id + "/adjust", { headers, data: {
        delta, reason: delta > 0 ? "purchase" : "waste", note: "Ajuste da conferência", idempotencyKey: uuid(),
      } })
      expect(response.status(), await response.text()).toBe(201)
    }
    await adjust(1)
    const recipe = await owner.patch(base + "/inventory/products/" + product.id + "/ingredient", { headers, data: {
      stockItemId: stockItem.id, quantityPerUnit: 1, idempotencyKey: uuid(),
    } })
    expect(recipe.status(), await recipe.text()).toBe(200)
    const alternative = await owner.post(base + "/products", { headers, data: {
      name: "Alternativa QA", priceCents: 1900, categoryId: category.id, idempotencyKey: uuid(),
    } })
    expect(alternative.status(), await alternative.text()).toBe(201)

    await page.goto("/")
    await expect(page.getByRole("button", { name: /Mesa 2/ })).toBeVisible()
    await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem("planora-food-offline-scope-v1")))).toBe(true)
    await context.setOffline(true)
    await expect(page.getByText("Modo offline · dados locais")).toBeVisible()
    for (const table of [1, 2]) {
      await page.getByRole("button", { name: new RegExp("Mesa " + table) }).click()
      await page.getByRole("button", { name: "Adicionar Prato QA" }).click()
      await page.getByRole("button", { name: "Finalizar pedido" }).click()
      const review = page.getByRole("dialog", { name: "Conferir antes de enviar" })
      await review.getByRole("checkbox").check()
      await review.getByRole("button", { name: "Salvar pendente" }).click()
      await expect(review).toBeHidden()
    }
    await adjust(-1)
    await context.setOffline(false)
    await expect(page.getByText("Conectado ao restaurante")).toBeVisible()
    await page.getByRole("button", { name: /Pendentes/ }).click()
    await page.getByRole("button", { name: "Sincronizar agora" }).click()
    await expect(page.getByRole("button", { name: "Corrigir pedido" })).toHaveCount(2)
    const conflict = page.getByRole("button", { name: "Corrigir pedido" }).first()
    await conflict.click()
    const editor = page.getByRole("dialog", { name: "Corrigir pedido offline" })
    await editor.getByRole("combobox", { name: "Produto do item 1" }).click()
    await page.getByRole("option", { name: "Alternativa QA" }).click()
    await editor.getByRole("button", { name: "Salvar correção" }).click()
    await expect(editor).toBeHidden()
    await page.getByRole("button", { name: "Reenviar este pedido" }).click()
    await expect(page.getByText("Pedido corrigido e confirmado pelo servidor.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Corrigir pedido" })).toHaveCount(1)
    const response = await owner.get(base + "/checks/" + check.id)
    expect(response.status()).toBe(200)
    const { orders } = await response.json()
    expect(orders).toHaveLength(1)
    expect(orders[0].items[0].name).toBe("Alternativa QA")
  } finally { await owner.dispose() }
})

async function expectFoodFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
}

test.describe("visual mobile do Planora Food", () => {
  const { viewport, deviceScaleFactor, hasTouch, isMobile, userAgent } = devices["iPhone 13"]
  test.use({ viewport, deviceScaleFactor, hasTouch, isMobile, userAgent })

  test("tema shadcn do proprietário mantém cards, navegação e layout mobile", async ({ request, page }, testInfo) => {
    const waiter = await contexts.newContext({ baseURL: origin })
    try {
      await fixture(request, waiter, page.request)
      await page.goto("/")
      await expect(page.locator('[data-food-shell]')).toBeVisible()
      const owner = page.locator('[data-food-page="owner"]')
      await expect(owner).toBeVisible()
      await expect(page.locator('[data-slot="sidebar-wrapper"]')).toBeVisible()
      await expect(page.locator('[data-slot="sidebar-inset"] [data-food-topbar]')).toBeVisible()
      await expect(page.locator('[data-food-topbar]')).toHaveCount(1)
      await expect(owner.locator('[data-food-metrics] [data-slot="card"]')).toHaveCount(4)
      const actions = owner.locator('[data-food-quick-actions]')
      await expect(actions).toBeVisible()
      await expect(actions.locator('[data-slot="button"]')).toHaveCount(3)
      for (const width of [320, 375, 390, 430, 767]) {
        await page.setViewportSize({ width, height: 844 })
        await expectFoodFits(page)
        const nav = page.getByRole("navigation", { name:"Seções do Food" })
        await expect(nav).toHaveCSS("position", "fixed")
        await expect(nav.getByRole("button", { name:"Início" })).toHaveAttribute("data-slot", "button")
        if(width===320 || width===390)await testInfo.attach(`Food proprietário - mobile ${width}px`,{
          body:await page.screenshot({fullPage:true}),contentType:"image/png"
        })
      }
      await page.setViewportSize({ width:390, height:844 })
      await page.getByRole("navigation", { name:"Seções do Food" }).getByRole("button", { name:"Mais" }).click()
      const more = page.getByRole("dialog", { name:"Mais", exact:true })
      await expect(more).toBeVisible()
      await testInfo.attach("Food proprietário - menu Mais aberto 390px",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
      await expect(more).toHaveCSS("border-top-left-radius", "26px")
      await more.getByRole("button", { name:"Estoque" }).click()
      await expect(page.getByText("Estoque e fichas técnicas", { exact:true })).toBeVisible()
      await page.setViewportSize({ width:1024, height:900 })
      await expectFoodFits(page)
      await testInfo.attach("Food proprietário - desktop 1024px",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
      // The "Estoque" step above switched the tab to inventory, unmounting the
      // overview metrics; go back to the overview before asserting the
      // desktop overview grid below. The desktop sidebar labels the tab
      // "Visão geral" ("Início" is the mobile tabbar label only).
      await page.getByRole("navigation", { name:"Seções do Food" }).getByRole("button", { name:"Visão geral" }).click()
      await expect(owner.locator('[data-food-metrics] [data-slot="card"]')).toHaveCount(4)
      // At this width the sidebar consumes part of the viewport: metrics must
      // still fit four columns and the operational panels should sit side by side.
      await page.setViewportSize({width:1260,height:900})
      const metricColumns=await owner.locator("[data-food-metrics]").evaluate(element=>
        getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean).length)
      const operationColumns=await owner.locator("[data-food-overview-layout]").evaluate(element=>
        getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean).length)
      expect(metricColumns).toBe(4)
      expect(operationColumns).toBe(2)
      await expectFoodFits(page)
      await testInfo.attach("Food proprietário - desktop 1260px",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
      const desktop = page.getByRole("navigation", { name:"Seções do Food" })
      await expect(page.locator('[data-food-sidebar] [data-slot="sidebar-header"]')).toBeVisible()
      await expect(page.locator('[data-food-sidebar] [data-slot="sidebar-footer"]')).toBeVisible()
      await expect(desktop).toHaveCSS("position", "static")
      await expect(desktop.getByRole("button", { name:"Equipe" })).toBeVisible()
      const sidebar=page.locator('[data-slot="sidebar"][data-state]')
      await expect(sidebar).toHaveAttribute("data-state","expanded")
      await page.getByRole("button",{name:"Alternar menu"}).click()
      await expect(sidebar).toHaveAttribute("data-state","collapsed")
      await page.getByRole("button",{name:"Alternar menu"}).click()
      await expect(sidebar).toHaveAttribute("data-state","expanded")
      for(const width of [768,1440]){
        await page.setViewportSize({width,height:900})
        await expectFoodFits(page)
        if(width===768)await testInfo.attach("Food proprietário - tablet 768px",{
          body:await page.screenshot({fullPage:true}),contentType:"image/png"
        })
      }
      await testInfo.attach("Food proprietário - desktop 1440px",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
    } finally { await waiter.dispose() }
  })

  test("cadastros só aparecem em Sheets e mantêm navegação e operação mobile",async({request,page})=>{
    const waiter=await contexts.newContext({baseURL:origin})
    try{
      await fixture(request,waiter,page.request)
      await page.setViewportSize({width:320,height:720})
      await page.goto("/")
      const bar=page.getByRole("navigation",{name:"Seções do Food"})
      await bar.getByRole("button",{name:"Mais"}).click()
      await page.getByRole("dialog",{name:"Mais",exact:true}).getByRole("button",{name:"Cardápio"}).click()
      await expect(page.getByRole("heading",{name:"Itens cadastrados"})).toBeVisible()
      await expect(page.getByRole("button",{name:"Novo produto"})).toBeVisible()
      await expect(page.getByRole("textbox",{name:"Nome"})).toHaveCount(0)
      await page.getByRole("button",{name:"Categorias",exact:true}).click()
      await expect(page.getByRole("dialog",{name:"Categorias",exact:true})).toBeVisible()
      await page.keyboard.press("Escape")
      await page.getByRole("button",{name:"Novo produto"}).click()
      await expect(page.getByRole("dialog",{name:"Novo produto",exact:true})).toBeVisible()
      await expect(page.getByRole("textbox",{name:"Nome"})).toBeVisible()
      await page.keyboard.press("Escape")
      await bar.getByRole("button",{name:"Mais"}).click()
      await page.getByRole("dialog",{name:"Mais",exact:true}).getByRole("button",{name:"Estoque"}).click()
      await expect(page.getByRole("heading",{name:"Estoque e fichas técnicas"})).toBeVisible()
      await page.getByRole("button",{name:"Novo ingrediente"}).click()
      await expect(page.getByRole("dialog",{name:"Novo ingrediente",exact:true})).toBeVisible()
      await page.keyboard.press("Escape")
      await page.getByRole("button",{name:"Fichas técnicas"}).click()
      await expect(page.getByRole("dialog",{name:"Ficha técnica do produto"})).toBeVisible()
      await page.keyboard.press("Escape")
      await bar.getByRole("button",{name:"Mesas",exact:true}).click()
      await page.getByRole("button",{name:"Nova mesa"}).click()
      await expect(page.getByRole("dialog",{name:"Nova mesa",exact:true})).toBeVisible()
      await page.keyboard.press("Escape")
      await bar.getByRole("button",{name:"Pedidos",exact:true}).click()
      await expect(page.getByRole("heading",{name:"Pedidos recebidos"})).toBeVisible()
      await expect(page.getByRole("textbox",{name:"Cliente",exact:true})).toHaveCount(0)
      await page.getByRole("button",{name:"Novo pedido"}).click()
      await expect(page.getByRole("dialog",{name:"Novo pedido para entrega"})).toBeVisible()
      await expect(page.getByRole("textbox",{name:"Cliente",exact:true})).toBeVisible()
      await expectFoodFits(page)
    }finally{await waiter.dispose()}
  })

  test("todas as seções da gerência ficam acessíveis pela navegação iOS", async ({ request, page }) => {
    const waiter = await contexts.newContext({ baseURL: origin })
    try {
      const { open, order, tables } = await fixture(request, waiter, page.request)
      const { check } = await open(tables[0].id, "Cliente de teste")
      await order(check.id)
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "Visão geral", exact: true })).toBeVisible()
      const bar = page.getByRole("navigation", { name: "Seções do Food" })
      await expect(bar).toHaveCSS("position", "fixed")
      await expect(bar.getByRole("button", { name: "Início" })).toHaveAttribute("aria-current", "page")
      const targets = await bar.getByRole("button").evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height))
      expect(targets.every(height => height >= 44)).toBe(true)
      for (const width of [320, 375, 390, 430, 767]) {
        await page.setViewportSize({ width, height: 844 })
        await expectFoodFits(page)
      }

      await page.setViewportSize({ width: 320, height: 720 })
      for (const section of [
        ["Pedidos", "Pedidos recebidos"], ["Mesas", "Mesa 1"], ["Caixa", "Abrir caixa"],
        ["Cardápio", "Itens cadastrados"], ["Estoque", "Estoque e fichas técnicas"],
        ["Relatórios", "Relatórios operacionais"], ["Impressão", "Fila de comandas"],
        ["Histórico", "Histórico auditável"], ["Equipe", "Equipe e permissões"],
      ]) {
        const [navLabel, visibleText] = section
        const direct = ["Pedidos", "Caixa", "Mesas"].includes(navLabel)
        if (direct) await bar.getByRole("button", { name: navLabel, exact: true }).click()
        else {
          await bar.getByRole("button", { name: "Mais" }).click()
          const sheet = page.getByRole("dialog", { name: "Mais", exact: true })
          await expect(sheet).toBeVisible()
          // The sheet slides in from the bottom over 500ms; wait for the
          // animation to settle before measuring its final position.
          await expect.poll(async () => {
            const bounds = await sheet.boundingBox()
            return bounds!.y + bounds!.height
          }, { timeout: 5000 }).toBeCloseTo(720, 0)
          await sheet.getByRole("button", { name: navLabel, exact: true }).click()
          await expect(sheet).toBeHidden()
          await expect(bar.getByRole("button", { name: "Mais" })).toHaveAttribute("data-food-tab-selected", "true")
        }
        if(navLabel==="Mesas")await expect(page.locator("[data-food-square-tables] [data-food-table]").first()).toBeVisible()
        else await expect(page.getByText(visibleText, { exact: true }).first()).toBeVisible()
        await expectFoodFits(page)
      }

      await bar.getByRole("button", { name: "Pedidos", exact: true }).click()
      await page.getByRole("button", { name: "Novo pedido" }).click()
      await page.getByRole("textbox", { name: "Cliente", exact: true }).fill("Cliente do delivery")
      await expect(bar).toBeHidden()
      await page.keyboard.press("Escape")
      await expect(bar).toBeVisible()

      await page.setViewportSize({ width: 768, height: 900 })
      await expect(bar).toHaveCSS("position", "static")
      await expect(bar.getByRole("button", { name: "Mais" })).toHaveCount(0)
      await expect(bar.getByRole("button", { name: "Impressão" })).toBeVisible()
      await expectFoodFits(page)
    } finally { await waiter.dispose() }
  })

  test("a comanda do garçom usa folha e alvos de toque mobile", async ({ request, page }) => {
    const { owner } = await fixture(request, page.request)
    try {
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "Mesas", exact: true })).toBeVisible()
      const bar = page.getByRole("navigation", { name: "Navegação do garçom" })
      await expect(bar).toHaveCSS("position", "fixed")
      await expect(bar.getByRole("button", { name: "Mesas", exact: true })).toHaveAttribute("aria-current", "page")
      await page.getByRole("button", { name: /Mesa 1/ }).click()
      const sheet = page.getByRole("dialog", { name: "Abrir mesa 1" })
      await expect(sheet).toHaveCSS("border-top-left-radius", "28px")
      const name = sheet.getByRole("textbox", { name: "Nome do cliente" })
      await expect(name).toHaveCSS("font-size", "16px")
      expect((await name.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await name.fill("Cliente da primeira mesa")
      await sheet.getByRole("button", { name: "Abrir comanda" }).click()
      await expect(sheet).toBeHidden()
      await expect(page.locator("[data-food-waiter-order-sheet]")).toBeVisible()
      await expect(page.locator("[data-food-waiter-order-footer]").getByRole("button", { name: "Finalizar pedido" })).toBeVisible()
      await expect(page.locator("[data-food-order-summary]")).toHaveCount(0)
      await expect(page.getByRole("button",{name:"Histórico da comanda"})).toHaveCount(0)
      await page.getByRole("button",{name:"Ações da comanda do garçom"}).click()
      await expect(page.getByRole("menuitem",{name:"Consultar pedidos"})).toBeVisible()
      await page.keyboard.press("Escape")
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 844 })
        await expectFoodFits(page)
        const add = page.getByRole("button", { name: "Adicionar Prato QA" })
        expect((await add.boundingBox())!.width).toBeGreaterThanOrEqual(44)
      }
    } finally { await owner.dispose() }
  })

  test("o caixa independente usa segmentos e folha de recebimento", async ({ request, page }) => {
    const waiter = await contexts.newContext({ baseURL: origin })
    const food = await fixture(request, waiter)
    try {
      await food.invite(page.request, "cashier")
      const { check } = await food.open(food.tables[0].id, "Cliente do caixa")
      await food.order(check.id)
      await food.post(food.owner, food.base + "/register/shifts", { openingCashCents: 0, idempotencyKey: uuid() }, 201)
      await page.setViewportSize({ width: 320, height: 740 })
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "Caixa", exact: true })).toBeVisible()
      const segments = page.getByRole("tablist", { name: "Seções do caixa" })
      await expect(segments.getByRole("tab", { name: "Recebimentos" })).toHaveAttribute("aria-selected", "true")
      await segments.getByRole("tab", { name: "Histórico" }).click()
      await expect(page.getByText("Lançamentos recentes")).toBeVisible()
      await segments.getByRole("tab", { name: "Recebimentos" }).click()
      await page.getByRole("button", { name: /Cliente do caixa/ }).click()
      await page.getByRole("button", { name: "Dividir conta" }).click()
      const sheet = page.getByRole("dialog", { name: "Dividir conta" })
      await expect(sheet).toHaveCSS("border-top-left-radius", "26px")
      await sheet.getByRole("button", { name: "Por item" }).click()
      await expect(sheet.getByRole("spinbutton", { name: "Prato QA para Pessoa 1" })).toBeVisible()
      await expectFoodFits(page)
    } finally {
      await waiter.dispose()
      await food.owner.dispose()
    }
  })

  test("o painel do entregador aplica os estados mobile de entregas", async ({ request, page }) => {
    const waiter = await contexts.newContext({ baseURL: origin })
    const food = await fixture(request, waiter)
    try {
      const courier = await food.invite(page.request, "courier")
      const { order } = await food.post(food.owner, food.base + "/orders", {
        channel: "delivery", customerName: "Cliente da entrega", deliveryAddress: "Rua Central, 10",
        items: [{ productId: food.product.id, quantity: 1 }], confirmed: true, idempotencyKey: uuid(),
      }, 201)
      async function patch(suffix: string, data: object) {
        const response = await food.owner.patch(food.base + "/orders/" + order.id + "/" + suffix, {
          headers, data: { ...data, idempotencyKey: uuid() },
        })
        expect(response.status(), await response.text()).toBe(200)
      }
      await patch("courier", { courierId: courier.id })
      for (const status of ["preparing", "ready", "dispatched"]) await patch("status", { status })
      await page.setViewportSize({ width: 320, height: 740 })
      await page.goto("/")
      await expect(page.getByRole("heading", { name: "Rota do dia" })).toBeVisible()
      const bar = page.getByRole("navigation", { name: "Navegação do entregador" })
      await expect(bar.getByRole("button", { name: "Entregas" })).toHaveAttribute("aria-current", "page")
      await page.getByRole("button", { name: "Registrar falha de entrega" }).click()
      const sheet = page.getByRole("dialog", { name: "Entrega não realizada?" })
      await expect(sheet).toHaveCSS("border-top-left-radius", "26px")
      await sheet.getByRole("button", { name: "Fechar", exact: true }).click()
      await bar.getByRole("button", { name: "Histórico" }).click()
      await expect(page.getByText("Nenhuma entrega nesta lista")).toBeVisible()
      await expectFoodFits(page)
    } finally {
      await waiter.dispose()
      await food.owner.dispose()
    }
  })
})


test("entregador cria pedido delivery sem acesso à gestão",async({request,page})=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter)
  try{
    await food.invite(page.request,"courier")
    await page.setViewportSize({width:390,height:844})
    await page.goto("/")
    await page.getByRole("button",{name:"Novo pedido",exact:true}).click()
    const sheet=page.getByRole("dialog",{name:"Novo pedido de delivery"})
    await expect(sheet).toBeVisible()
    await sheet.getByRole("textbox",{name:"Cliente"}).fill("Cliente Entregador QA")
    await sheet.getByRole("textbox",{name:"Endereço de entrega"}).fill("Rua Principal, 202")
    await sheet.getByRole("button",{name:"Adicionar item"}).click()
    await sheet.getByRole("button",{name:"Confirmar pedido"}).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByText("Pedido enviado ao restaurante. A gerência fará a atribuição e o despacho.")).toBeVisible()
    const response=await food.owner.get(food.base+"/snapshot")
    expect(response.status()).toBe(200)
    const {snapshot}=await response.json()
    expect(snapshot.orders.some((order:{channel:string;customerName:string})=>
      order.channel==="delivery"&&order.customerName==="Cliente Entregador QA")).toBe(true)
    await expect(page.getByRole("heading",{name:"Rota do dia"})).toBeVisible()
    await expect(page.getByRole("heading",{name:"Relatórios operacionais"})).toHaveCount(0)
  }finally{await food.owner.dispose();await waiter.dispose()}
})

test("dono vê relatório real e registra gasto com controle de tenant",async({request,page})=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    await page.setViewportSize({width:1440,height:900})
    await page.goto("/")
    const insights=page.getByRole("region",{name:"Indicadores financeiros e de vendas"})
    await expect(insights).toBeVisible()
    await expect(insights.getByText("Produtos mais vendidos")).toBeVisible()
    await insights.getByRole("button",{name:"Despesa"}).click()
    const sheet=page.getByRole("dialog",{name:"Registrar despesa"})
    await sheet.getByRole("textbox",{name:"Descrição"}).fill("Aluguel do restaurante")
    await sheet.getByRole("textbox",{name:"Valor (R$)"}).fill("95,50")
    await sheet.getByRole("button",{name:"Registrar despesa"}).click()
    await expect(sheet).toBeHidden()
    // "R$ 95,50" appears three times in the region (Despesas metric,
    // negative partial balance and the expense row), so assert the exact
    // metric value and the expense description instead of the bare text.
    await expect(insights.locator('[data-food-financial-metrics]').getByText("R$ 95,50", { exact: true })).toBeVisible()
    await expect(insights.getByText("Aluguel do restaurante")).toBeVisible()
    const response=await food.owner.get(food.base+"/reports/7")
    expect(response.status()).toBe(200)
    expect((await response.json()).report.expenses.totalCents).toBe(9550)
  }finally{await food.owner.dispose();await waiter.dispose()}
})


test("gerente cria pedido de mesa no próprio painel Food",async({request,page})=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    const {check}=await food.open(food.tables[0].id,"Cliente da mesa gerencial")
    await page.goto("/")
    // "Pedidos" also exists as an overview quick-action button; scope the
    // navigation to the Food nav to reach the orders tab.
    await page.getByRole("navigation", { name: "Seções do Food" }).getByRole("button",{name:"Pedidos",exact:true}).click()
    await page.getByRole("button",{name:"Pedido de mesa"}).click()
    const sheet=page.getByRole("dialog",{name:"Novo pedido de mesa"})
    await expect(sheet).toBeVisible()
    // Secondary table orders require explicitly choosing the open check;
    // the first check is no longer auto-selected.
    await sheet.getByRole("combobox",{name:"Comanda aberta"}).click()
    await page.getByRole("option",{name:/Cliente da mesa gerencial/}).click()
    await sheet.getByRole("button",{name:"Adicionar",exact:true}).click()
    await sheet.getByRole("button",{name:"Revisar pedido da mesa"}).click()
    const confirm=page.getByRole("dialog",{name:"Confirmar pedido da mesa"})
    await expect(confirm).toBeVisible()
    await confirm.getByRole("button",{name:"Confirmar",exact:true}).click()
    await expect(confirm).toBeHidden()
    const response=await food.owner.get(food.base+"/checks/"+check.id)
    expect(response.status()).toBe(200)
    const history=await response.json()
    expect(history.orders.some((order:{items:{name:string}[]})=>
      order.items.some(item=>item.name==="Prato QA"))).toBe(true)
  }finally{await food.owner.dispose();await waiter.dispose()}
})


test("sidebar Food usa shadcn inset, busca e recolhimento sem quebrar o iPhone",async({request,page},testInfo)=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    await page.setViewportSize({width:1440,height:900})
    await page.goto("/")
    // data-food-sidebar lands on the sidebar container while data-variant
    // and data-state live on the [data-slot="sidebar"] wrapper; target the
    // wrapper so the inset-variant and collapse assertions resolve.
    const sidebar=page.locator('[data-slot="sidebar"][data-variant="inset"]')
    await expect(sidebar).toBeVisible()
    await expect(page.getByRole("navigation",{name:"Seções do Food"})).toBeVisible()
    await testInfo.attach("Food shadcn sidebar - expandido",{
      body:await page.screenshot({fullPage:true}),contentType:"image/png"
    })
    await page.getByRole("button",{name:"Alternar menu"}).click()
    await expect(sidebar).toHaveAttribute("data-state","collapsed")
    await testInfo.attach("Food shadcn sidebar - recolhido",{
      body:await page.screenshot({fullPage:true}),contentType:"image/png"
    })
    await page.keyboard.press("Control+k")
    await expect(sidebar).toHaveAttribute("data-state","expanded")
    const search=page.getByRole("textbox",{name:"Buscar no menu"})
    await search.fill("estoque")
    await expect(sidebar.getByRole("button",{name:"Estoque"})).toBeVisible()
    await expect(sidebar.getByRole("button",{name:"Pedidos"})).toHaveCount(0)
    await sidebar.getByRole("button",{name:"Estoque"}).click()
    await expect(page.getByRole("heading",{name:"Estoque"})).toBeVisible()
    await expect(search).toHaveCount(0)
    await page.setViewportSize({width:390,height:844})
    await expect(page.locator("[data-food-tabbar]")).toBeVisible()
    await expectFoodFits(page)
    await testInfo.attach("Food shadcn sidebar - iPhone tabbar preservada",{
      body:await page.screenshot({fullPage:true}),contentType:"image/png"
    })
  }finally{await food.owner.dispose();await waiter.dispose()}
})


test("mesas do dono são tiles quadrados em mobile e desktop, sem banners no topo",async({request,page},testInfo)=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    const {category:drinks}=await food.post(food.owner,food.base+"/categories",{
      name:"Bebidas QA",idempotencyKey:uuid(),
    },201)
    await food.post(food.owner,food.base+"/products",{
      name:"Água QA",priceCents:450,categoryId:drinks.id,idempotencyKey:uuid(),
    },201)
    await food.open(food.tables[0].id,"Cliente teste")
    await page.setViewportSize({width:390,height:844})
    await page.goto("/")
    await expect(page.locator("[data-food-page-hero]")).toHaveCount(0)
    const nav=page.getByRole("navigation",{name:"Seções do Food"})
    await expect(nav.locator("[data-food-tabbar-items] > [data-slot=button]").first()).toBeVisible()
    const navOrder=await nav.locator("[data-food-tabbar-items] > [data-slot=button]").evaluateAll(elements=>elements.map(item=>item.textContent?.trim()))
    expect(navOrder.slice(0,3)).toEqual(["Início","Mesas","Pedidos"])
    await page.getByRole("button",{name:"Abrir menu"}).click()
    await expect(page.locator('[data-sidebar="sidebar"][data-mobile="true"]')).toBeVisible()
    await page.keyboard.press("Escape")
    await nav.getByRole("button",{name:"Mesas",exact:true}).click()
    const tiles=page.locator("[data-food-square-tables] [data-food-table]")
    await expect(tiles).toHaveCount(4)
    await expect(tiles.first().locator("[data-food-table-number]")).toHaveText("1")
    await expect(tiles.first().locator("[data-food-table-number]")).not.toContainText("Mesa")
    await expect(tiles.first().locator('[data-food-table-check]')).toBeVisible()
    await expect(tiles.first().locator('span[aria-hidden="true"].absolute.left-2.top-2')).toHaveCount(0)
    await expect(page.locator('[data-food-square-tables] [data-food-table="occupied"]')).toHaveCount(1)
    await expect(page.locator('[data-food-square-tables] [data-food-table="free"]')).toHaveCount(3)
    await expect(tiles.first()).toHaveClass(/bg-red-200/)
    await expect(tiles.nth(1)).toHaveClass(/bg-emerald-200/)
    await expect(tiles.first()).toContainText("Cliente teste")
    await expect(tiles.first().locator("[data-food-table-timer]")).toContainText(/\d{2}:\d{2}/)
    await expect(tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"})).toBeVisible()
    await tiles.first().getByRole("button",{name:"Menu da mesa 1"}).click()
    await expect(page.getByRole("menuitem",{name:"Fechar Mesa"})).toBeVisible()
    await page.getByRole("menuitem",{name:"Fechar Mesa"}).click()
    const closeSheet=page.locator("[data-food-table-close-sheet]")
    await expect(closeSheet).toBeVisible()
    await expect(closeSheet.getByRole("heading",{name:"Fechar Mesa 1?"})).toBeVisible()
    await expect(closeSheet.locator("[data-food-close-preview]")).toBeVisible()
    await expect(closeSheet.locator("[data-food-close-preview]")).toContainText("R$ 0,00")
    await expect(closeSheet.getByRole("button",{name:"Fechar Mesa"})).toBeEnabled()
    // The close sheet slides in from the bottom over 500ms; wait for the
    // animation to settle before measuring its final position.
    await expect.poll(async () => {
      const rect = await closeSheet.evaluate(element => element.getBoundingClientRect().toJSON())
      return rect.bottom
    }, { timeout: 5000 }).toBeLessThanOrEqual(848)
    const closeRect=await closeSheet.evaluate(element=>element.getBoundingClientRect().toJSON())
    expect(closeRect.top).toBeGreaterThan(0)
    expect(closeRect.bottom).toBeLessThanOrEqual(848)
    await closeSheet.getByRole("button",{name:"Cancelar"}).click()
    await expect(closeSheet).toBeHidden()
    await expect(tiles.first()).toHaveAttribute("data-food-table","occupied")
    for(const width of [320,375,390,430,768,1024,1440]){
      await page.setViewportSize({width,height:844})
      await expectFoodFits(page)
      const boxes=await tiles.evaluateAll(elements=>elements.map(element=>{
        const rect=element.getBoundingClientRect()
        return {width:rect.width,height:rect.height}
      }))
      expect(boxes.length).toBe(4)
      for(const box of boxes)expect(Math.abs(box.width-box.height)).toBeLessThanOrEqual(2)
      if(width===390||width===1440)await testInfo.attach("Mesas do dono "+width+"px",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
    }
    await page.setViewportSize({width:390,height:844})
    await tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    const details=page.locator("[data-food-table-order-sheet]")
    await expect(details).toBeVisible()
    await expect(details.getByRole("heading",{name:"Mesa 1"})).toBeVisible()
    await expect(details.getByRole("button",{name:"Consultar pedidos enviados"})).toHaveCount(0)
    await expect(details.getByRole("region",{name:"Histórico da comanda"})).toHaveCount(0)
    await expect(details.locator("[data-food-empty-order-hint]")).toBeVisible()
    await expect.poll(async()=>{
      const rect=await details.evaluate(element=>element.getBoundingClientRect().toJSON())
      return rect.bottom
    }).toBeLessThanOrEqual(848)
    const detailsRect=await details.evaluate(element=>element.getBoundingClientRect().toJSON())
    expect(detailsRect.top).toBeGreaterThan(0)
    await details.getByRole("button",{name:"Ações da comanda"}).click()
    await expect(page.getByRole("menuitem",{name:"Transferir mesa"})).toBeVisible()
    await expect(page.getByRole("menuitem",{name:"Dividir comanda"})).toBeVisible()
    await expect(page.getByRole("menuitem",{name:"Consultar pedidos"})).toBeVisible()
    await expect(page.getByRole("menuitem",{name:"Fechar painel"})).toBeVisible()
    await expect(page.getByRole("menuitem",{name:"Fechar Mesa"})).toBeVisible()
    await page.getByRole("menuitem",{name:"Fechar Mesa"}).click()
    await expect(closeSheet).toBeVisible()
    await closeSheet.getByRole("button",{name:"Cancelar"}).click()
    await expect(closeSheet).toBeHidden()
    await tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    await expect(details).toBeVisible()
    await expect(details.getByRole("button",{name:"Adicionar pedido"})).toBeVisible()
    await expect(details.getByRole("button",{name:"Finalizar pedido"})).toBeVisible()
    await details.getByRole("button",{name:"Adicionar pedido"}).click()
    await expect(details.getByRole("heading",{name:"Adicionar pedido"})).toBeVisible()
    await expect(details.locator("[data-food-table-order-composer]")).toBeVisible()
    await expect(details.getByRole("textbox",{name:"Buscar item do cardápio"})).toBeVisible()
    await expect(details.getByRole("button",{name:"Adicionar pedido",exact:true})).toHaveCount(0)
    await details.getByRole("button",{name:"Voltar à comanda"}).click()
    await expect(details.getByRole("heading",{name:"Mesa 1"})).toBeVisible()
    await expect(details.locator("[data-food-table-order-composer]")).toHaveCount(0)
    await details.getByRole("button",{name:"Adicionar pedido"}).click()
    await expect(details.getByRole("heading",{name:"Adicionar pedido"})).toBeVisible()
    await details.getByRole("button",{name:"Bebidas QA"}).click()
    await expect(details.locator("[data-food-order-products]")).toContainText("Água QA")
    await expect(details.locator("[data-food-order-products]")).not.toContainText("Prato QA")
    await details.getByRole("button",{name:"Todos"}).click()
    await details.getByRole("button",{name:"Adicionar Prato QA"}).click()
    await details.getByRole("textbox",{name:"Observação de Prato QA"}).fill("Sem cebola")
    await expect(details.locator("[data-food-order-cart]")).toContainText("1 item")
    await details.getByRole("button",{name:"Fechar painel da comanda"}).click()
    await expect(details).toBeHidden()
    await tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    await details.getByRole("button",{name:"Finalizar pedido"}).click()
    await expect(details.locator("[data-food-table-order-review]")).toBeVisible()
    await expect(details.locator("[data-food-table-order-review]")).toContainText("Prato QA")
    await expect(details.locator("[data-food-table-order-review]")).toContainText("Sem cebola")
    await expect(details.locator("[data-food-order-review-total]")).toHaveText("R$ 20,00")
    await details.getByRole("button",{name:"Confirmar pedido"}).click()
    await expect(details.locator("[data-food-order-success]")).toContainText("Pedido confirmado:")
    await expect(details.locator("[data-food-order-cart]")).toHaveCount(0)
    await details.getByRole("button",{name:"Ações da comanda"}).click()
    await page.getByRole("menuitem",{name:"Fechar Mesa"}).click()
    await expect(closeSheet.locator("[data-food-close-preview]")).toContainText("pedido(s) ainda não estão prontos")
    await expect(closeSheet.getByRole("button",{name:"Fechar Mesa"})).toBeDisabled()
    await expect(closeSheet.getByRole("button",{name:"Ver pedidos em andamento"})).toBeVisible()
    await closeSheet.getByRole("button",{name:"Cancelar"}).click()
    await expect(closeSheet).toBeHidden()
    // Opening the close sheet closes the comanda panel by design; reopen it.
    await tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    await expect(details).toBeVisible()
    await details.getByRole("button",{name:"Fechar painel da comanda"}).click()
    await expect(details).toBeHidden()
    await tiles.first().getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    await expect(details).toBeVisible()
    await details.getByRole("button",{name:"Ações da comanda"}).click()
    await page.getByRole("menuitem",{name:"Transferir mesa"}).click()
    await expect(details.locator("[data-food-table-transfer]")).toBeVisible()
    await details.getByRole("combobox",{name:"Mesa livre de destino"}).click()
    await page.getByRole("option",{name:"Mesa 4"}).click()
    await details.getByRole("button",{name:"Continuar"}).click()
    await expect(details.locator("[data-food-table-transfer-confirm]")).toBeVisible()
    await details.getByRole("button",{name:"Voltar",exact:true}).click()
    await details.getByRole("button",{name:/Voltar à comanda/}).click()
    await details.getByRole("button",{name:"Fechar painel da comanda"}).click()
    await tiles.nth(1).getByRole("button",{name:"Abrir mesa 2"}).click()
    const opening=page.locator("[data-food-table-open-sheet]")
    await expect(opening).toBeVisible()
    await expect(opening.getByRole("heading",{name:"Mesa 2"})).toBeVisible()
    await expect.poll(async()=>{
      const rect=await opening.evaluate(element=>element.getBoundingClientRect().toJSON())
      return rect.bottom
    }).toBeLessThanOrEqual(848)
    const openingRect=await opening.evaluate(element=>element.getBoundingClientRect().toJSON())
    expect(openingRect.top).toBeGreaterThan(240)
    await opening.getByRole("textbox",{name:"Nome do cliente"}).fill("Cliente Mobile")
    await opening.getByRole("button",{name:"Abrir comanda"}).click()
    await expect(opening).toBeHidden()
    await expect(details).toBeVisible()
    await expect(details.getByRole("heading",{name:"Adicionar pedido"})).toBeVisible()
    await expect(details).toContainText("Mesa 2 · Cliente Mobile")
    await expect(details.locator("[data-food-table-order-composer]")).toBeVisible()
    await expect(tiles.nth(1)).toHaveAttribute("data-food-table","occupied")
  }finally{await food.owner.dispose();await waiter.dispose()}
})

test("pedido da mesa mantém a mesma chave após confirmação incerta e não duplica no servidor",async({request,page})=>{
  const waiter=await contexts.newContext({baseURL:origin})
  const food=await fixture(request,waiter,page.request)
  try{
    const {check}=await food.open(food.tables[0].id,"Cliente reconexão")
    await page.setViewportSize({width:390,height:844})
    await page.goto("/")
    const nav=page.getByRole("navigation",{name:"Seções do Food"})
    await nav.getByRole("button",{name:"Mesas",exact:true}).click()
    await page.getByRole("button",{name:"Abrir comanda da mesa 1"}).click()
    const details=page.locator("[data-food-table-order-sheet]")
    await details.getByRole("button",{name:"Adicionar pedido"}).click()
    await details.getByRole("button",{name:"Adicionar Prato QA"}).click()
    await details.getByRole("button",{name:"Revisar pedido"}).click()
    const keys:string[]=[]
    let aborted=false
    await page.route("**/api/tenants/*/food/orders",async route=>{
      if(route.request().method()!=="POST"){await route.continue();return}
      const payload=route.request().postDataJSON() as {idempotencyKey:string}
      keys.push(payload.idempotencyKey)
      if(!aborted){
        aborted=true
        const response=await route.fetch()
        expect(response.status()).toBe(201)
        await route.abort("failed")
      }else await route.continue()
    })
    await details.getByRole("button",{name:"Confirmar pedido"}).click()
    await expect(details.getByRole("button",{name:"Tentar novamente"})).toBeVisible()
    await expect(details).toContainText("sem duplicar")
    await details.getByRole("button",{name:"Tentar novamente"}).click()
    await expect(details.locator("[data-food-order-success]")).toBeVisible()
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    const response=await food.owner.get(food.base+"/checks/"+check.id)
    expect(response.status()).toBe(200)
    const history=await response.json()
    expect(history.orders).toHaveLength(1)
  }finally{await food.owner.dispose();await waiter.dispose()}
})

test("mesas do garçom exibem verde, vermelho e relógio sem perder abertura de comanda",async({request,page},testInfo)=>{
  const food=await fixture(request,page.request)
  try{
    await food.open(food.tables[1].id,"Cliente garçom")
    await page.setViewportSize({width:390,height:844})
    await page.goto("/")
    await expect(page.locator("[data-food-page-hero]")).toHaveCount(0)
    const tiles=page.locator('[data-food-square-tables] [data-food-table]')
    await expect(tiles).toHaveCount(4)
    await expect(tiles.first().locator("[data-food-table-number]")).toHaveText("1")
    await expect(tiles.first().locator("[data-food-table-number]")).not.toContainText("Mesa")
    await expect(tiles.nth(0).locator('span[aria-hidden="true"].absolute.left-2.top-2')).toHaveCount(0)
    await expect(tiles.nth(1).locator("[data-food-table-check]")).toBeVisible()
    await expect(tiles.nth(0)).toHaveClass(/bg-emerald-200/)
    await expect(tiles.nth(1)).toHaveClass(/bg-red-200/)
    await expect(tiles.nth(1)).toContainText("Cliente garçom")
    await expect(tiles.nth(1).locator("[data-food-table-timer]")).toContainText(/\d{2}:\d{2}/)
    await expect(tiles.nth(0).locator("[data-food-table-timer]")).toHaveCount(0)
    for(const width of [320,390,430,768,1024]){
      await page.setViewportSize({width,height:844})
      await expectFoodFits(page)
      const boxes=await tiles.evaluateAll(elements=>elements.map(element=>{
        const rect=element.getBoundingClientRect()
        return {width:rect.width,height:rect.height}
      }))
      for(const box of boxes)expect(Math.abs(box.width-box.height)).toBeLessThanOrEqual(2)
      if(width===390)await testInfo.attach("Mesas do garçom iPhone",{
        body:await page.screenshot({fullPage:true}),contentType:"image/png"
      })
    }
    await page.getByRole("button",{name:/Mesa 1/}).click()
    await expect(page.getByRole("dialog",{name:"Abrir mesa 1"})).toBeVisible()
  }finally{await food.owner.dispose()}
})
