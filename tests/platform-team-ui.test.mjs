import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8")

test("equipe administrativa exibe apenas áreas operacionais sem blocos redundantes", () => {
  const page = source("src/components/superadmin/platform-team-page.tsx")
  assert.doesNotMatch(page, /Permissões da plataforma|Últimas alterações|Ainda não há alterações registradas/)
  assert.match(page, /Pessoas e cargos/)
  assert.match(page, /<PlatformInvitationsPanel/)
  assert.match(page, /Proprietários ativos/)
})

test("modais de equipe usam componentes shadcn e preservam confirmações protegidas", () => {
  const team = source("src/components/superadmin/platform-team-page.tsx")
  const invites = source("src/components/superadmin/platform-invitations-panel.tsx")

  for (const page of [team, invites]) {
    assert.match(page, /from "@\/components\/ui\/dialog"/)
    assert.match(page, /from "@\/components\/ui\/field"/)
    assert.match(page, /<FieldLabel/)
    assert.match(page, /overscroll-contain/)
    assert.match(page, /onEscapeKeyDown/)
  }
  assert.match(team, /<Avatar/)
  assert.match(team, /<FieldError/)
  assert.match(team, /setDialogError/)
  assert.match(team, /platformTeamClient\.grant/)
  assert.match(team, /platformTeamClient\.changeRole/)
  assert.match(team, /platformTeamClient\.revoke/)
  assert.match(team, /autoComplete="current-password"/)
  assert.match(team, /autoComplete="one-time-code"/)
  assert.match(invites, /platformInvitationClient\.create/)
  assert.match(invites, /platformInvitationClient\.revoke/)
  assert.match(invites, /Link do convite administrativo/)
  assert.match(invites, /pattern="\\\+\[1-9\]/)
})

test("equipe tem layout próprio mobile sem tabela larga e sem duplicação de ação de convite", () => {
  const team = source("src/components/superadmin/platform-team-page.tsx")
  const invites = source("src/components/superadmin/platform-invitations-panel.tsx")
  assert.match(team, /data-team-mobile-list/)
  assert.match(team, /xl:hidden/)
  assert.match(team, /hidden xl:block/)
  assert.match(team, /grid-cols-\[minmax\(0,1fr\)_auto\]/)
  assert.match(team, /aria-label="Buscar administrador por e-mail"/)
  assert.match(invites, /data-invitations-mobile-list/)
  assert.match(invites, /aria-label="Atualizar convites"/)
  assert.doesNotMatch(invites, /Novo convite/)
  assert.match(invites, /Nenhum convite por enquanto/)
  assert.match(invites, /data\.total > 0/)
})

test("mobile: ações full-width e indicadores compactos sem alterar o desktop", () => {
  const team = source("src/components/superadmin/platform-team-page.tsx")
  const invites = source("src/components/superadmin/platform-invitations-panel.tsx")

  assert.match(team, /col-span-2 h-10 w-full min-w-0/)
  assert.match(team, /grid-cols-2 p-0 sm:grid-cols-3/)
  assert.match(team, /px-3 py-3 sm:px-5 sm:py-5/)
  assert.match(team, /col-start-2 justify-self-end sm:col-start-auto/)
  assert.match(team, /hidden xl:block/)
  assert.match(team, /<Table>/)
  assert.doesNotMatch(team, /data-team-sections|data-team-overview-row/)
  assert.match(invites, /px-4 py-4 text-center sm:px-5 sm:py-9/)
  assert.match(invites, /hidden size-10 items-center justify-center/)
  assert.match(invites, /<Table>/)
  assert.match(invites, /platformInvitationClient\.create/)
  assert.match(invites, /platformInvitationClient\.revoke/)
})
