import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('modal de edição é amplo, acessível e possui edição de marca persistente', () => {
  const editor = source('src/components/superadmin/edit-company-dialog.tsx')
  const media = source('src/components/superadmin/company-profile-media.tsx')
  const converter = source('src/lib/company-branding-image.ts')
  assert.match(editor,/data-company-edit-profile/)
  assert.match(editor,/max-w-\[990px\]/)
  assert.match(editor,/CompanyProfileMedia/)
  assert.match(editor,/adminClient\.companyDetails\(companyId\)/)
  assert.match(editor,/adminClient\.updateCompany\(companyId, changes\)/)
  for(const tag of ['Selecionar logo','Selecionar banner','Alterar logo','Alterar banner',
    'Remover logo','Remover banner','edit-company-description','edit-company-website'])
    assert.ok(editor.includes(tag),tag)
  assert.match(media,/data-company-profile-banner/)
  assert.match(media,/data-company-profile-logo/)
  assert.match(converter,/image\/webp/)
  assert.match(converter,/canvas\.toDataURL/)
})

test('editor equilibrado sem altura fixa e com overflow apenas quando necessário',()=>{
  const editor = source('src/components/superadmin/edit-company-dialog.tsx')
  assert.match(editor,/data-company-profile-editor-body/)
  assert.match(editor,/data-company-profile-preview/)
  assert.match(editor,/max-h-\[min\(92dvh,760px\)\]/)
  assert.doesNotMatch(editor,/h-\[min\(94dvh,840px\)\]/)
  assert.match(editor,/lg:grid-cols-\[minmax\(0,0\.96fr\)_minmax\(0,1\.04fr\)\]/)
  assert.match(editor,/overflow-y-auto/)
  assert.match(editor,/Identidade visual/)
  assert.match(editor,/Dados da empresa/)
  assert.match(editor,/Sobre a empresa/)
  assert.match(editor,/Salvar alterações/)
  assert.match(editor,/CompanyProfileMedia/)
  assert.match(editor,/prepareCompanyImage/)
  assert.match(editor,/setLogo\(null\)/)
  assert.match(editor,/setBanner\(null\)/)
  assert.doesNotMatch(editor,/O perfil é visível na página de detalhes\. Permissões, assinatura/)
})

test('editor não exibe textos auxiliares repetitivos',()=>{
  const editor = source('src/components/superadmin/edit-company-dialog.tsx')
  assert.match(editor,/DialogDescription className="sr-only"/)
  assert.match(editor,/\{description && <p/)
  for(const text of [
    'Personalize a aparência e as informações do negócio.',
    'A descrição do negócio aparecerá aqui.',
    'PNG, JPG ou WebP. Recorte e otimização automáticos.',
    'Essas informações aparecem na página de detalhes da empresa.',
    '>Prévia</span>',
  ]) assert.ok(!editor.includes(text),text)
  for(const essential of ['Identidade visual','Dados da empresa','Nome da empresa',
    'Telefone','Sobre a empresa','Site','Alterar logo','Alterar banner','Salvar alterações'])
    assert.ok(editor.includes(essential),essential)
})

test('abrir detalhes pelo fundo sem capturar as ações internas',()=>{
  const listing = source('src/components/superadmin/company-directory.tsx')
  assert.match(listing,/data-company-row-open/)
  assert.match(listing,/data-company-card-open/)
  assert.match(listing,/absolute inset-0 z-0/)
  assert.match(listing,/relative z-10/)
  assert.match(listing,/closest\("button,a,input,select,textarea"\)/)
  assert.match(listing,/onClick=\{\(\) => onEdit\(company\)\}/)
})

test('detalhes exibem banner e logo sem liberar operações sem permissão',()=>{
  const details = source('src/components/superadmin/company-details-page.tsx')
  const client = source('src/lib/api/companies.ts')
  assert.match(details,/data-company-details-profile/)
  assert.match(details,/logo=\{data\.branding\?\.logo\}/)
  assert.match(details,/banner=\{data\.branding\?\.banner\}/)
  assert.match(details,/data\.branding\?\.description/)
  assert.match(details,/data\.branding\?\.website/)
  assert.match(details,/!readOnly && <Button variant="outline" size="sm" onClick=\{\(\) => setEditing\(true\)\}/)
  assert.match(client,/export type CompanyBranding/)
  assert.match(client,/branding: CompanyBranding/)
})

test('detalhes exibem lápis para troca rápida de banner/logo e ações em menu',()=>{
  const media = source('src/components/superadmin/company-profile-media.tsx')
  const details = source('src/components/superadmin/company-details-page.tsx')
  const dashboard = source('src/components/superadmin/dashboard.tsx')
  const client = source('src/lib/api/companies.ts')
  for(const key of ['data-company-quick-banner','data-company-quick-logo',
    'onEditBanner','onEditLogo','aria-label="Alterar banner da empresa"','aria-label="Alterar logo da empresa"']) {
    assert.ok(media.includes(key),key)
  }
  const menu = source('src/components/superadmin/company-actions-menu.tsx')
  const dialog = source('src/components/superadmin/company-action-dialog.tsx')
  for (const key of ['data-company-actions-menu','DropdownMenuTrigger','DropdownMenuItem',
    'Suspender licença','Excluir empresa']) assert.ok(menu.includes(key), key)
  for (const key of ['data-company-delete-dialog','name === company.name','adminClient.deleteCompany(company.id, name)']) {
    assert.ok(dialog.includes(key), key)
  }
  for (const key of ['CompanyActionsMenu','CompanyActionDialog','prepareCompanyImage(file, kind)']) {
    assert.ok(details.includes(key), key)
  }
  assert.ok(!details.includes('>Cadastro ativo</Badge>'))
  assert.match(dashboard,/canDelete=\{user\.platformRole === "owner"\}/)
  assert.match(client,/deleteCompany: \(id: string, confirmName: string\)/)
})
