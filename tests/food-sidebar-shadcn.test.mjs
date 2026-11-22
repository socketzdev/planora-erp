import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('Food owner sidebar is built from project shadcn primitives and follows inset shell',()=>{
  const nav=source('src/components/food/owner-navigation.tsx')
  const owner=source('src/components/food/owner-panel.tsx')
  const superadmin=source('src/components/app-sidebar.tsx')
  const sidebar=source('src/components/ui/sidebar.tsx')
  assert.match(nav,/from "@\/components\/ui\/sidebar"/)
  for(const element of ['SidebarHeader','SidebarContent','SidebarFooter','SidebarGroup','SidebarGroupContent',
    'SidebarGroupLabel','SidebarInput','SidebarMenu','SidebarMenuItem','SidebarMenuButton','SidebarRail'])
    assert.match(nav,new RegExp('<'+element+'(?:[\\s/>])'),element+' must be a real shadcn primitive')
  assert.match(nav,/<Sidebar data-food-sidebar side=\{isMobile\?"right":"left"\} collapsible="icon" variant="inset"/)
  assert.match(superadmin,/<Sidebar collapsible="icon" variant="inset"/)
  assert.match(sidebar,/function SidebarProvider\(/)
  assert.match(owner,/<SidebarInset className="min-w-0 bg-background md:border/)
  assert.match(owner,/--sidebar-width":"16rem"/)
  assert.doesNotMatch(nav,/<aside\b|<button\b|#[0-9a-f]{3,8}\b/)
})

test('Owner Food sidebar keeps all real sections, active state, account and mobile tabbar',()=>{
  const nav=source('src/components/food/owner-navigation.tsx')
  for(const section of ['overview','orders','tables','cashier','catalog','inventory','reports','print','logs','team'])
    assert.match(nav,new RegExp('id:"'+section+'"'),section+' missing')
  for(const label of ['Painel','Operação','Gestão','Buscar páginas','Minha conta'])
    assert.ok(nav.includes(label),label+' missing')
  assert.match(nav,/isActive=\{tab===section\.id\}/)
  assert.match(nav,/aria-current=\{tab===section\.id\?"page":undefined\}/)
  assert.match(nav,/onChange\(section\.id\)/)
  assert.match(nav,/setOpenMobile\(false\)/)
  assert.match(nav,/onSelect=\{onAccount\}/)
  assert.match(nav,/onSelect=\{\(\)=>void onLogout\(\)\}/)
  assert.match(nav,/data-food-tabbar/)
  assert.match(nav,/data-food-more/)
  assert.match(nav,/<SheetContent side="bottom"/)
})

test('Owner search filters menu on desktop, supports keyboard and preserves Food-only theme',()=>{
  const nav=source('src/components/food/owner-navigation.tsx')
  const css=source('src/styles/food-mobile.css')
  assert.match(nav,/const query=search\.trim\(\)\.toLocaleLowerCase\("pt-BR"\)/)
  assert.match(nav,/group\.ids\.includes\(section\.id\)/)
  assert.match(nav,/section\.label\.toLocaleLowerCase\("pt-BR"\)\.includes\(query\)/)
  assert.match(nav,/event\.key\.toLowerCase\(\)!=="k"/)
  assert.match(nav,/if\(document\.querySelector\(/)
  assert.match(nav,/searchRef\.current\?\.focus\(\)/)
  assert.match(nav,/aria-label="Buscar no menu"/)
  assert.match(css,/\[data-planora-food\]/)
  assert.match(css,/--sidebar-accent:/)
  assert.doesNotMatch(css,/--sidebar-accent:\s*#[0-9a-f]+/)
})
