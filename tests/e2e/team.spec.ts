import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"

test("owner and waiter onboarding preserve team access while Food writes are blocked", async ({ page, browser }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button",{name:"Entrar"}).click()

  const unique = Date.now().toString()
  const companyName = "Equipe E2E " + unique
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  const company = await page.request.post("/api/admin/companies", {
    headers: { Origin: new URL(page.url()).origin },
    data: { name: companyName, idempotencyKey: randomUUID() },
  })
  expect(company.status()).toBe(201)
  await page.goto("/superadmin/companies")
  await expect(page.getByRole("heading",{name:"Todas as empresas"})).toBeVisible()
  const row = page.getByRole("row",{name:new RegExp(companyName)})
  await expect(row).toBeVisible()
  await row.getByRole("button",{name:"Ver estrutura de "+companyName}).click()
  const dialog=page.getByRole("dialog",{name:"Estrutura da empresa"})
  await expect(dialog).toBeVisible()
  const ownerEmail="owner.e2e."+unique+"@example.test"
  await dialog.getByRole("textbox",{name:"E-mail do convidado"}).fill(ownerEmail)
  await dialog.getByRole("button",{name:"Criar link de convite"}).click()
  const inviteLink=await dialog.getByRole("textbox",{name:"Link de convite"}).inputValue()
  expect(inviteLink).toContain("#invite=")
  await dialog.getByRole("button",{name:"Concluir"}).click()

  const ownerContext=await browser.newContext()
  try {
    const owner=await ownerContext.newPage()
    const token = new URL(inviteLink).hash.replace(/^#invite=/, "")
    const inviteRequests: { path: string; method: string; body: string | null }[] = []
    owner.on("request", request => {
      const url = new URL(request.url())
      if (url.pathname.startsWith("/api/team/invitations/")) {
        inviteRequests.push({ path: url.pathname + url.search, method: request.method(), body: request.postData() })
      }
    })
    await owner.goto(inviteLink)
    await expect(owner.getByRole("heading",{name:"Convite para o Planora"})).toBeVisible()
    await expect(owner.getByText(companyName)).toBeVisible()
    expect(inviteRequests.some(request => request.path === "/api/team/invitations/preview" &&
      request.method === "POST" && request.body && JSON.parse(request.body).token === token)).toBe(true)
    expect(inviteRequests.every(request => !request.path.includes(token))).toBe(true)
    await owner.getByRole("textbox",{name:"Nova senha"}).fill("local-owner-strong-password-123!")
    await owner.getByRole("textbox",{name:"Confirmar senha"}).fill("local-owner-strong-password-123!")
    await owner.getByRole("button",{name:"Criar conta e aceitar convite"}).click()
    await expect(owner.getByRole("alert")).toContainText("operações de escrita bloqueadas")
    await owner.getByRole("navigation",{name:"Seções do Food"}).getByRole("button",{name:"Mesas",exact:true}).click()
    await expect(owner.getByRole("button",{name:"Nova mesa",exact:true})).toBeDisabled()
    // The desktop "Minha conta" header button is md:hidden for the owner;
    // open the account from the sidebar footer email chip instead.
    await owner.getByRole("button",{name:ownerEmail}).click()
    await owner.getByRole("menuitem",{name:"Minha conta"}).click()
    await expect(owner.getByRole("heading",{name:"Suas empresas"})).toBeVisible()
    await expect(owner.getByText("Seu cargo:")).toBeVisible()
    await expect(owner.getByRole("heading",{name:"Equipe e permissões"})).toBeVisible()
    await expect(owner.getByText(ownerEmail).first()).toBeVisible()

    const waiterEmail="waiter.e2e."+unique+"@example.test"
    await owner.getByRole("textbox",{name:"E-mail do convidado"}).fill(waiterEmail)
    const teamForm=owner.locator('form[aria-label="Convidar para a equipe"]')
    await teamForm.getByRole("combobox",{name:"Cargo do convite"}).click()
    await owner.getByRole("option",{name:"Garçom"}).click()
    await teamForm.getByRole("button",{name:"Criar link de convite"}).click()
    const waiterInvite=await owner.getByRole("textbox",{name:"Link de convite"}).inputValue()
    const waiterContext=await browser.newContext()
    try {
      const waiter=await waiterContext.newPage()
      await waiter.goto(waiterInvite)
      await waiter.getByRole("textbox",{name:"Nova senha"}).fill("staff-waiter-strong-password-123!")
      await waiter.getByRole("textbox",{name:"Confirmar senha"}).fill("staff-waiter-strong-password-123!")
      await waiter.getByRole("button",{name:"Criar conta e aceitar convite"}).click()
      await expect(waiter.getByRole("alert")).toContainText("A licença Food está inativa.")
      await waiter.getByRole("button",{name:"Minha conta",exact:true}).click()
      await expect(waiter.getByRole("heading",{name:"Suas empresas"})).toBeVisible()
      await expect(waiter.getByText("Garçom",{exact:true})).toBeVisible()
      await expect(waiter.getByText("Seu cargo não permite administrar pessoas.",{exact:false})).toBeVisible()
      await expect(waiter.getByRole("button",{name:"Criar link de convite"})).toHaveCount(0)
    } finally { await waiterContext.close() }
  } finally { await ownerContext.close() }
})

