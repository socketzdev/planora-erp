import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('o Food usa shell único e tokens shadcn isolados do Superadmin',()=>{
  const shell=source('src/components/food/food-workspace.tsx')
  const styles=source('src/styles/food-mobile.css')
  assert.match(shell,/data-food-shell/)
  assert.match(shell,/data-food-topbar/)
  assert.match(shell,/from "@\/components\/ui\/separator"/)
  assert.match(styles,/\[data-planora-food\]/)
  assert.match(styles,/--sidebar-accent:/)
  assert.match(styles,/data-slot="sidebar-container"/)
  assert.match(styles,/data-food-print-sheet/)
  assert.doesNotMatch(styles,/--food-canvas:/)
})

test('o menu do dono é o shadcn Sidebar verdadeiro, e Mais é um Sheet acessível',()=>{
  const nav=source('src/components/food/owner-navigation.tsx')
  assert.match(nav,/from "@\/components\/ui\/sidebar"/)
  assert.match(nav,/<Sidebar /)
  assert.match(nav,/<SidebarMenuButton /)
  assert.match(nav,/<Sheet /)
  assert.match(nav,/<SheetContent /)
  assert.match(nav,/<SheetTitle /)
  assert.match(nav,/data-food-tabbar/)
  assert.match(nav,/data-food-tab-selected=/)
  assert.match(nav,/aria-current=/)
  assert.doesNotMatch(nav,/<Card /)
  const labels=['Visão geral','Mesas','Cardápio','Estoque','Pedidos','Caixa','Relatórios','Impressão','Histórico','Equipe']
  labels.forEach(label=>assert.ok(nav.includes('"'+label+'"'),label))
})

test('visão geral mostra apenas métricas e filas reais e preserva operações',()=>{
  const panel=source('src/components/food/owner-panel.tsx')
  assert.match(panel,/<SidebarProvider /)
  assert.match(panel,/<SidebarInset /)
  assert.match(panel,/from "@\/components\/ui\/skeleton"/)
  assert.match(panel,/foodClient\.snapshot/)
  assert.match(panel,/data-food-metrics/)
  assert.match(panel,/data-food-quick-actions/)
  assert.match(panel,/data-food-table-grid/)
  assert.match(panel,/data\.orders\.slice\(0,5\)/)
  assert.match(panel,/data\.tables\.filter\(table=>table\.checkId\)/)
  assert.match(panel,/FoodOwnerCatalog/)
  assert.match(panel,/FoodOwnerOrders/)
  assert.match(panel,/FoodOwnerInventory/)
  assert.match(panel,/FoodOwnerReports/)
  assert.match(panel,/FoodCashierPanel/)
  assert.match(panel,/TeamManagement/)
  assert.match(panel,/foodClient\.closeCheck/)
})

test('cadastro de cardápio é tabela, filtros e sheets; pedidos não exibem formulário o tempo todo',()=>{
  const catalog=source('src/components/food/owner-setup.tsx')
  const orders=source('src/components/food/owner-orders.tsx')
  assert.match(catalog,/from "@\/components\/ui\/table"/)
  assert.match(catalog,/<Table /)
  assert.match(catalog,/Filtrar categoria/)
  assert.match(catalog,/<Sheet /)
  assert.match(catalog,/Novo produto/)
  assert.match(catalog,/Nova mesa/)
  assert.match(orders,/Novo pedido/)
  assert.match(orders,/Bairros de entrega/)
  assert.match(orders,/<SheetContent /)
  assert.match(orders,/foodClient\.deliveryOrder/)
  assert.match(orders,/foodClient\.status/)
  assert.match(orders,/foodClient\.assign/)
  assert.match(orders,/foodClient\.returnDelivery/)
})

test('painéis de equipe usam shadcn sem modificar os handlers de operação',()=>{
  for(const path of ['waiter-panel.tsx','courier-panel.tsx','cashier-panel.tsx']){
    const panel=source('src/components/food/'+path)
    assert.match(panel,/data-food-page-header/)
    assert.match(panel,/from "@\/components\/ui\/card"/)
    assert.match(panel,/from "@\/components\/ui\/button"/)
  }
})
