import { test, expect } from "@playwright/test"

async function openSecurity(page: import("@playwright/test").Page) {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await expect(page.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading", { name: "Segurança da conta" })).toBeVisible()
}

test("Superadmin security center loads real sessions, activity and guided safeguards",async ({page})=>{
  await openSecurity(page)
  await expect(page.getByText("Verificação de segurança")).toBeVisible()
  await expect(page.getByRole("heading", {name:"Sessões ativas"})).toBeVisible()
  await expect(page.getByText("Sessão atual")).toBeVisible()
  await expect(page.getByRole("heading", {name:"Atividade recente"})).toBeVisible()
  await expect(page.getByText(/Acesso com senha/).first()).toBeVisible()
  await expect(page.getByRole("button", {name:"Encerrar todas as sessões"})).toBeVisible()
  await expect(page.getByRole("button", {name:"Configurar autenticador"})).toBeVisible()
  await expect(page.getByRole("heading", {name:"Alterar senha"})).toBeVisible()
  const secrets=await page.locator('input[type="password"]').count()
  expect(secrets).toBeGreaterThan(0)
})

test("security enrollment stays local, can be cancelled without exposing the secret after cancel",async ({page})=>{
  await openSecurity(page)
  await page.getByLabel("Confirme sua senha para começar").fill("playwright-admin-password-123!")
  await page.getByRole("button", {name:"Configurar autenticador"}).click()
  await expect(page.getByRole("img", {name:/QR Code para configurar/})).toBeVisible()
  await expect(page.getByText(/gerado somente no seu navegador/i)).toBeVisible()
  await page.getByRole("button", {name:"Cancelar configuração"}).click()
  await expect(page.getByRole("img", {name:/QR Code para configurar/})).toHaveCount(0)
  await expect(page.getByRole("button", {name:"Configurar autenticador"})).toBeVisible()
})

test("security center mobile has no horizontal overflow and provides confirmation for session revocation",async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await openSecurity(page)
  await expect(page.getByRole("heading", {name:"Sessões ativas"})).toBeVisible()
  await page.getByRole("button", {name:"Encerrar todas as sessões"}).click()
  await expect(page.getByRole("dialog", {name:"Encerrar todas as sessões"})).toBeVisible()
  await expect(page.getByRole("dialog").getByLabel("Senha atual")).toBeVisible()
  await page.getByRole("dialog").getByRole("button", {name:"Cancelar"}).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  const width=await page.evaluate(()=>document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
})


test("new Superadmin authenticator enrollment keeps recovery codes visible until acknowledgement and rotates them",async ({page})=>{
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-security-recovery@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button",{name:"Entrar"}).click()
  await expect(page.getByText("Empresas cadastradas",{exact:true})).toBeVisible()
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading",{name:"Segurança da conta"})).toBeVisible()
  await page.getByLabel("Confirme sua senha para começar").fill("playwright-admin-password-123!")
  await page.getByRole("button",{name:"Configurar autenticador"}).click()
  await expect(page.getByRole("img",{name:/QR Code para configurar/})).toBeVisible()
  const secret=await page.locator('#security-mfa code').textContent()
  expect(secret).toBeTruthy()
  // RFC 6238, SHA1/TOTP, base32 decoded independently from the application.
  const {createHmac}=await import('node:crypto')
  function makeCode(secretText:string){
    const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
    let bits=0,acc=0
    const bytes:number[]=[]
    for(const character of secretText.toUpperCase().replace(/=+$/,'')){
      const index=alphabet.indexOf(character)
      if(index<0)throw new Error("Unexpected Base32 secret character")
      acc=(acc<<5)|index;bits+=5
      if(bits>=8){bits-=8;bytes.push((acc>>bits)&255)}
    }
    const step=Buffer.alloc(8)
    step.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
    const mac=createHmac("sha1",Buffer.from(bytes)).update(step).digest()
    const offset=mac[mac.length-1]&15
    const value=(((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3])%1000000
    return String(value).padStart(6,"0")
  }
  await page.locator("#mfa-confirm-code").fill(makeCode(secret!))
  await page.getByRole("button",{name:"Ativar autenticador"}).click()
  await expect(page.getByRole("heading",{name:"Guarde seus códigos de recuperação"})).toBeVisible()
  const codes=await page.locator('[aria-label="Códigos de recuperação gerados"] code').allTextContents()
  expect(codes.length).toBe(10)
  await page.getByRole("button",{name:"Já guardei os códigos"}).click()
  await expect(page.locator('[aria-label="Códigos de recuperação gerados"]')).toHaveCount(0)
  await expect(page.getByText("Seu autenticador está ativo")).toBeVisible()
  await page.locator("#mfa-action-password").fill("playwright-admin-password-123!")
  await page.locator("#mfa-action-code").fill(codes[0])
  await page.getByRole("button",{name:"Gerar novos códigos"}).click()
  await expect(page.getByText(/Novos códigos emitidos/)).toBeVisible()
  const renewed=await page.locator('[aria-label="Códigos de recuperação gerados"] code').allTextContents()
  expect(renewed.length).toBe(10)
  expect(renewed).not.toContain(codes[0])
  await page.getByRole("button",{name:"Já guardei os códigos"}).click()
})

test("session danger zone requires current password and destroys the current authenticated session",async ({page})=>{
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-security-logout@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button",{name:"Entrar"}).click()
  await expect(page.getByText("Empresas cadastradas",{exact:true})).toBeVisible()
  await page.goto("/superadmin/security")
  await expect(page.getByRole("heading",{name:"Sessões ativas"})).toBeVisible()
  await page.getByRole("button",{name:"Encerrar todas as sessões"}).click()
  const dialog=page.getByRole("dialog",{name:"Encerrar todas as sessões"})
  await dialog.locator("#security-revoke-password").fill("playwright-admin-password-123!")
  await dialog.getByRole("button",{name:"Encerrar todas",exact:true}).click()
  await expect(page.getByRole("button",{name:"Entrar"})).toBeVisible()
  const status=await page.evaluate(async()=>(await fetch("/api/auth/security/overview",{cache:"no-store"})).status)
  expect(status).toBe(401)
})
