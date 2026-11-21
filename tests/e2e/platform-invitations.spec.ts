import { test, expect } from "@playwright/test"

test("convite administrativo shadcn: proprietário cria, conta existente confirma e entra como leitura",async({page,browser})=>{
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button",{name:"Entrar"}).click()
  await page.getByRole("button",{name:"Equipe administrativa"}).click()
  await expect(page.getByRole("heading",{name:"Equipe administrativa"})).toBeVisible()
  await page.getByRole("button",{name:"Convidar administrador"}).click()
  const modal=page.getByRole("dialog",{name:"Convidar administrador"})
  await modal.getByLabel("E-mail da pessoa").fill("playwright-invite-recipient@example.test")
  await modal.getByRole("combobox",{name:"Cargo do novo convite"}).click()
  await page.getByRole("option",{name:"Leitura",exact:true}).click()
  await modal.getByLabel("Confirme sua senha de proprietário").fill("playwright-admin-password-123!")
  await modal.getByRole("button",{name:"Criar convite"}).click()
  const copy=page.getByRole("dialog",{name:"Convite pronto para compartilhar"})
  await expect(copy).toBeVisible()
  const link=await copy.getByRole("textbox",{name:"Link do convite administrativo"}).inputValue()
  expect(link).toContain("/#platform-invite=")
  await copy.getByRole("button",{name:"Concluir"}).click()
  await expect(page.getByRole("row",{name:/playwright-invite-recipient@example.test.*Pendente/})).toBeVisible()

  const context=await browser.newContext()
  try{
    const recipient=await context.newPage()
    const requests:string[]=[]
    recipient.on("request",request=>{
      if(new URL(request.url()).pathname.startsWith("/api/platform/invitations/"))requests.push(request.url())
    })
    await recipient.goto(link)
    await expect(recipient.getByRole("heading",{name:"Convite para administrar o Planora"})).toBeVisible()
    await expect(recipient.getByText("Entre na sua conta existente")).toBeVisible()
    await recipient.getByLabel("E-mail").fill("playwright-invite-recipient@example.test")
    await recipient.getByLabel("Senha").fill("playwright-admin-password-123!")
    await recipient.getByRole("button",{name:"Entrar"}).click()
    await expect(recipient.getByLabel("Confirme sua senha atual")).toBeVisible()
    await recipient.getByLabel("Confirme sua senha atual").fill("playwright-admin-password-123!")
    await recipient.getByRole("button",{name:"Aceitar convite administrativo"}).click()
    await expect(recipient).toHaveURL(/\/$/)
    await expect(recipient.getByText("Empresas cadastradas",{exact:true})).toBeVisible()
    await expect(recipient.getByRole("button",{name:"Criar empresa"})).toHaveCount(0)
    const bearer=new URL(link).hash.slice(1)
    expect(requests.every(url=>!url.includes(bearer))).toBe(true)
  }finally{await context.close()}
  await page.getByRole("button",{name:"Atualizar convites"}).click()
  await expect(page.getByRole("row",{name:/playwright-invite-recipient@example.test.*Aceito/})).toBeVisible()
})

