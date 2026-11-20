import { test, expect } from "@playwright/test"

test("plataforma: owner concede leitura, viewer não altera empresas e revogação encerra sessão", async ({ page, browser }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await page.getByRole("button", { name: "Equipe administrativa" }).click()
  await expect(page.getByRole("heading", { name: "Equipe administrativa" })).toBeVisible()
  await expect(page.getByText("Proprietários ativos")).toBeVisible()
  if ((await page.getByRole("row", { name: /playwright-team-member@example.test/ }).count()) === 0) {
    await page.getByRole("button", { name: "Vincular conta existente" }).click()
    const dialog = page.getByRole("dialog", { name: "Adicionar à equipe" })
    await dialog.getByLabel("E-mail da conta existente").fill("playwright-team-member@example.test")
    await dialog.getByRole("combobox", { name: "Cargo inicial" }).click()
    await page.getByRole("option", { name: "Leitura", exact: true }).click()
    await dialog.getByLabel("Confirme sua senha").fill("playwright-admin-password-123!")
    await dialog.getByRole("button", { name: "Confirmar alteração" }).click()
    await expect(dialog).not.toBeVisible()
  }
  await expect(page.getByRole("row", { name: /playwright-team-member@example.test/ })).toBeVisible()

  const viewerContext = await browser.newContext()
  try {
    const viewer = await viewerContext.newPage()
    await viewer.goto("/")
    await viewer.getByLabel("E-mail").fill("playwright-team-member@example.test")
    await viewer.getByLabel("Senha").fill("playwright-admin-password-123!")
    await viewer.getByRole("button", { name: "Entrar" }).click()
    await expect(viewer.getByText("Empresas cadastradas", { exact: true })).toBeVisible()
    await expect(viewer.getByRole("button", { name: "Criar empresa" })).toHaveCount(0)
    await viewer.getByRole("button", { name: "Equipe administrativa" }).click()
    await expect(viewer.getByRole("heading", { name: "Equipe administrativa" })).toBeVisible()
    await expect(viewer.getByText("Seu cargo permite visualizar, mas não alterar acessos.")).toBeVisible()
    await expect(viewer.getByRole("button", { name: "Vincular conta existente" })).toHaveCount(0)
    await viewer.getByRole("button", { name: "Empresas", exact: true }).first().click()
    await expect(viewer.getByRole("heading", { name: "Empresas", exact: true, level: 1 })).toBeVisible()
    await expect(viewer.getByRole("button", { name: "Criar empresa" })).toHaveCount(0)

    await page.getByRole("button", { name: "Equipe administrativa" }).click()
    const targetRow = page.getByRole("row", { name: /playwright-team-member@example.test/ })
    await targetRow.getByRole("button", { name: "Revogar acesso de playwright-team-member@example.test" }).click()
    const revoke = page.getByRole("dialog", { name: "Revogar acesso" })
    await revoke.getByLabel("Confirme sua senha").fill("playwright-admin-password-123!")
    await revoke.getByRole("button", { name: "Confirmar alteração" }).click()
    await expect(revoke).not.toBeVisible()
    await viewer.reload()
    await expect(viewer.getByRole("button", { name: "Entrar" })).toBeVisible()
  } finally {
    await viewerContext.close()
  }
})

test("equipe administrativa: painel compacto e diálogos shadcn sem alterações ao cancelar", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await page.getByRole("button", { name: "Equipe administrativa" }).click()

  await expect(page.getByRole("heading", { name: "Equipe administrativa" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Pessoas e cargos" })).toBeVisible()
  await expect(page.getByText("Permissões da plataforma", { exact: true })).toHaveCount(0)
  await expect(page.getByText("Últimas alterações", { exact: true })).toHaveCount(0)

  await page.getByRole("button", { name: "Vincular conta existente" }).click()
  let dialog = page.getByRole("dialog", { name: "Adicionar à equipe" })
  await expect(dialog.getByLabel("E-mail da conta existente")).toBeVisible()
  await expect(dialog.getByRole("combobox", { name: "Cargo inicial" })).toBeVisible()
  await expect(dialog.getByLabel("Confirme sua senha")).toBeVisible()
  await dialog.getByLabel("E-mail da conta existente").fill("cancelar@exemplo.com")
  await dialog.getByRole("button", { name: "Cancelar" }).click()
  await expect(dialog).not.toBeVisible()

  await page.getByRole("button", { name: "Vincular conta existente" }).click()
  dialog = page.getByRole("dialog", { name: "Adicionar à equipe" })
  await expect(dialog.getByLabel("E-mail da conta existente")).toHaveValue("")
  await dialog.getByRole("button", { name: "Cancelar" }).click()

  await page.getByRole("button", { name: "Convidar administrador" }).click()
  const invitation = page.getByRole("dialog", { name: "Convidar administrador" })
  await expect(invitation.getByLabel("E-mail da pessoa")).toBeVisible()
  await expect(invitation.getByRole("combobox", { name: "Cargo do novo convite" })).toBeVisible()
  await expect(invitation.getByLabel("Confirme sua senha de proprietário")).toBeVisible()
  await invitation.getByRole("button", { name: "Cancelar" }).click()
  await expect(invitation).not.toBeVisible()
})

test("equipe administrativa: cards mobile, ações utilizáveis e sem overflow horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/")
  await page.getByLabel("E-mail").fill("playwright-admin@example.test")
  await page.getByLabel("Senha").fill("playwright-admin-password-123!")
  await page.getByRole("button", { name: "Entrar" }).click()
  await page.goto("/superadmin/team")

  const section = page.locator("[data-planora-platform-team]")
  await expect(page.getByRole("heading", { name: "Equipe administrativa" })).toBeVisible()
  await expect(section.locator("[data-team-mobile-list]")).toBeVisible()
  await expect(section.getByRole("button", { name: "Convidar administrador" })).toBeVisible()
  await expect(section.getByRole("button", { name: "Vincular conta existente" })).toBeVisible()
  await expect(section.getByRole("button", { name: "Atualizar", exact: true })).toBeVisible()
  await expect(section.getByLabel("Buscar administrador por e-mail")).toBeVisible()
  await expect(section.locator("table")).not.toBeVisible()

  const dimensions = await section.evaluate(element => ({
    visibleWidth: element.clientWidth, contentWidth: element.scrollWidth,
  }))
  expect(dimensions.contentWidth).toBeLessThanOrEqual(dimensions.visibleWidth + 2)

  await section.getByRole("button", { name: "Convidar administrador" }).click()
  const dialog = page.getByRole("dialog", { name: "Convidar administrador" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel("E-mail da pessoa")).toBeVisible()
  await dialog.getByRole("button", { name: "Cancelar" }).click()
  await expect(dialog).not.toBeVisible()

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(section.locator("table").first()).toBeVisible()
  await expect(section.locator("[data-team-mobile-list]")).not.toBeVisible()
})
