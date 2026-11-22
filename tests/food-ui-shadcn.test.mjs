import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('Planora Food has a scoped shadcn design system for all operating roles',()=>{
  const shell=source('src/components/food/food-workspace.tsx')
  const styles=source('src/styles/food-mobile.css')
  assert.match(shell,/data-food-shell/)
  assert.match(shell,/data-food-topbar/)
  assert.match(shell,/from "@\/components\/ui\/separator"/)
  assert.match(shell,/from "@\/components\/ui\/badge"/)
  assert.match(styles,/\[data-planora-food\]/)
  assert.match(styles,/\[data-food-tabbar\]/)
  assert.match(styles,/data-food-print-sheet/)
  assert.doesNotMatch(styles,/--food-canvas:/)
})

test('Owner navigation uses shadcn controls with desktop sidebar and mobile bottom sheet',()=>{
  const navigation=source('src/components/food/owner-navigation.tsx')
  assert.match(navigation,/from "@\/components\/ui\/button"/)
  assert.match(navigation,/from "@\/components\/ui\/card"/)
  assert.match(navigation,/<Button /)
  assert.match(navigation,/data-food-tabbar/)
  assert.match(navigation,/DialogContent/)
  assert.match(navigation,/aria-current=/)
  assert.match(navigation,/data-food-tab-selected=/)
  for(const section of ['Visão geral','Mesas','Cardápio','Estoque','Pedidos','Caixa','Relatórios','Impressão','Histórico','Equipe'])
    assert.ok(navigation.includes('"'+section+'"'),section+' must stay reachable')
})

test('Owner operational panel keeps live APIs while using consistent shadcn dashboard',()=>{
  const panel=source('src/components/food/owner-panel.tsx')
  assert.match(panel,/from "@\/components\/ui\/skeleton"/)
  assert.match(panel,/data-food-metrics/)
  assert.match(panel,/data-food-table-grid/)
  assert.match(panel,/FoodOwnerCatalog/)
  assert.match(panel,/FoodOwnerOrders/)
  assert.match(panel,/FoodOwnerInventory/)
  assert.match(panel,/FoodOwnerReports/)
  assert.match(panel,/FoodCashierPanel/)
  assert.match(panel,/TeamManagement/)
  assert.match(panel,/foodClient\.snapshot/)
  assert.match(panel,/foodClient\.closeCheck/)
  assert.match(panel,/data-food-quick-actions/)
})

test('Staff panels use shadcn-card chrome without changing operation handlers',()=>{
  for(const path of ['waiter-panel.tsx','courier-panel.tsx','cashier-panel.tsx']){
    const panel=source('src/components/food/'+path)
    assert.match(panel,/data-food-page-header/)
    assert.match(panel,/from "@\/components\/ui\/card"/)
    assert.match(panel,/data-food-/)
  }
})
