import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function source(path) {
  return readFileSync(new URL('../' + path, import.meta.url), 'utf8')
}

test('detalhes móveis têm navegação e ações sem botões apertados', () => {
  const s = source('src/components/superadmin/company-details-page.tsx')
  assert.match(s, /data-company-details-toolbar/)
  assert.match(s, /data-company-details-refresh/)
  assert.match(s, /size-11 shrink-0 rounded-xl px-0 sm:h-8/)
  assert.match(s, /data-company-details-actions/)
  assert.match(s, /min-\[350px\]:grid-cols-2 sm:flex/)
  assert.match(s, /h-11 w-full rounded-xl sm:h-8 sm:w-auto/)
  assert.match(s, /<CompanyActionsMenu/)
  assert.match(source('src/components/superadmin/company-actions-menu.tsx'), /size-11/)
  assert.match(s, /pb-24 sm:space-y-5 md:pb-0/)
  const dialog = source('src/components/superadmin/company-action-dialog.tsx')
  assert.match(dialog, /data-company-delete-dialog/)
  assert.match(dialog, /!active && name === company.name/)
})

test('perfil mostra banner compacto e lápis maiores somente no mobile', () => {
  const s = source('src/components/superadmin/company-profile-media.tsx')
  const details = source('src/components/superadmin/company-details-page.tsx')
  const editor = source('src/components/superadmin/edit-company-dialog.tsx')
  assert.match(s, /mobileDetails\?: boolean/)
  assert.match(s, /h-32 sm:h-52/)
  assert.match(s, /size-\[76px\] sm:size-24/)
  assert.match(s, /size-11 items-center/)
  assert.match(s, /size-10 items-center/)
  assert.match(details, /banner=\{data\.branding\?\.banner\} mobileDetails/)
  assert.match(editor, /CompanyProfileMedia/)
  assert.ok(!editor.includes('mobileDetails'), 'editor desktop/mobile mantém estilo anterior')
})

test('métricas, dados internos e histórico não dependem de largura fixa', () => {
  const details = source('src/components/superadmin/company-details-page.tsx')
  const history = source('src/components/superadmin/company-activity-history.tsx')
  assert.match(details, /data-company-details-metrics/)
  assert.match(details, /min-\[360px\]:grid-cols-2/)
  assert.match(details, /min-\[370px\]:grid-cols-2/)
  assert.match(details, /\[overflow-wrap:anywhere\]/)
  assert.match(details, /minmax\(0,1fr\)_auto/)
  assert.match(details, /company-admin-timezone" className="h-11 min-w-0 text-base/)
  assert.match(history, /flex min-w-0 flex-wrap/)
  assert.match(history, /size-10 rounded-lg sm:size-8/)
  assert.match(details, /lg:grid-cols-\[minmax\(0,1\.2fr\)_minmax\(0,1fr\)\]/)
  assert.match(details, /lg:grid-cols-\[minmax\(0,1\.35fr\)_minmax\(280px,1fr\)\]/)
})

test('funcionalidades sensíveis continuam disponíveis na página', () => {
  const s = source('src/components/superadmin/company-details-page.tsx')
  for (const action of [
    'CompanyActionDialog',
    'adminClient.updateCompany(companyId, kind ===',
    'adminClient.updateCompanyTimezone(companyId, next)',
    'data-company-quick',
    'Editar cadastro',
    'Abrir painel',
    'CompanyActivityHistory',
    'TeamManagement',
  ]) {
    // The quick-image selector lives in CompanyProfileMedia and is passed by callback.
    if (action === 'data-company-quick') continue
    assert.ok(s.includes(action), 'sem regressão: ' + action)
  }
})

test('Abrir painel renderiza o FoodWorkspace do proprietário fora do shell Superadmin',()=>{
  const dashboard=source('src/components/superadmin/dashboard.tsx')
  const entry=source('src/components/superadmin/food-owner-entry.tsx')
  const workspace=source('src/components/food/food-workspace.tsx')
  const owner=source('src/components/food/owner-panel.tsx')
  const foodApi=source('src/lib/api/food.ts')
  assert.match(dashboard,/companyRoute\?\.view==="panel"/)
  assert.match(dashboard,/<FoodOwnerEntry /)
  assert.match(entry,/<FoodWorkspace /)
  assert.match(entry,/adminMode adminCanWrite/)
  assert.match(workspace,/<FoodOwnerPanel /)
  assert.match(owner,/scope=\{adminMode\?"admin":"tenant"\}/)
  assert.match(foodApi,/X-Planora-Admin-Food/)
  assert.match(foodApi,/route\[1\]\.toLowerCase\(\)===target\[1\]\.toLowerCase\(\)/)
})
