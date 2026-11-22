import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")

test("mesas compactas continuam quadradas e arredondadas",()=>{
  const owner=read("src/components/food/owner-panel.tsx")
  const waiter=read("src/components/food/waiter-panel.tsx")
  for(const code of [owner,waiter]){
    assert.match(code,/data-food-table-grid data-food-square-tables/)
    assert.match(code,/grid-cols-2/)
    assert.match(code,/min-\[375px\]:grid-cols-3/)
    assert.match(code,/sm:grid-cols-4/)
    assert.match(code,/lg:grid-cols-6/)
    assert.match(code,/xl:grid-cols-8/)
    assert.match(code,/aspect-square/)
    assert.match(code,/rounded-\[18px\]/)
    assert.match(code,/items-center justify-center/)
    assert.match(code,/text-center/)
    assert.match(code,/justify-center gap-1 text-center/)
    assert.match(code,/data-food-table=\{table\.checkId/)
  }
  const tile=owner.slice(owner.indexOf("{data.tables.map(table=><div"),owner.indexOf("</div>)}",owner.indexOf("{data.tables.map(table=><div"))+9)
  assert.match(tile,/data-food-table/)
  assert.doesNotMatch(tile,/<Card\b|<CardContent\b/)
  assert.match(tile,/\{table\.number\}/)
  assert.match(tile,/bg-emerald-600/)
  assert.match(tile,/bg-red-600/)
  assert.match(tile,/bg-red-200\/75/)
  assert.match(tile,/bg-emerald-200\/75/)
  assert.match(tile,/data-food-table-timer/)
  assert.match(tile,/formatFoodTableTime\(table\.openedAt,clock\)/)
})

test("menu direito na mesa oferece detalhes e encerramento com permissão mantida",()=>{
  const owner=read("src/components/food/owner-panel.tsx")
  assert.match(owner,/from "@\/components\/ui\/dropdown-menu"/)
  assert.match(owner,/<DropdownMenuTrigger asChild>/)
  assert.match(owner,/aria-label=\{"Menu da mesa "\+table\.number\}/)
  assert.match(owner,/onSelect=\{\(\)=>setViewing\(table\.checkId\)\}/)
  assert.match(owner,/disabled=\{disabled\} onSelect=\{\(\)=>setClosing\(table\.checkId\)\}/)
  assert.match(owner,/onClick=\{\(\)=>setViewing\(table\.checkId\)\}/)
  assert.match(owner,/aria-label="Abrir menu"/)
})

test("navegação mobile tem Mesas em segundo e sidebar abre pelo lado direito",()=>{
  const nav=read("src/components/food/owner-navigation.tsx")
  const a=nav.indexOf('{ id:"overview"')
  const b=nav.indexOf('{ id:"tables"')
  const c=nav.indexOf('{ id:"orders"')
  const d=nav.indexOf('{ id:"cashier"')
  assert.ok(a>=0&&a<b&&b<c&&c<d)
  assert.match(nav,/const primary=sections\.slice\(0,4\)/)
  assert.match(nav,/side=\{isMobile\?"right":"left"\}/)
  assert.match(nav,/data-food-tabbar-items/)
  assert.match(nav,/aria-current=\{tab===section\.id\?"page":undefined\}/)
  assert.match(nav,/setOpenMobile\(false\)/)
})

test("mini mesas do garçom ainda abrem comandas e aceitam rascunhos offline",()=>{
  const waiter=read("src/components/food/waiter-panel.tsx")
  assert.match(waiter,/aria-label=\{"Mesa "\+table\.number\+\(table\.checkId\?" ocupada":" livre"\)\}/)
  assert.match(waiter,/disabled=\{!table\.checkId&&!canDraft\}/)
  assert.match(waiter,/setSelectedTableId\(table\.id\)/)
  assert.match(waiter,/if\(table\.checkId\)setTab\("order"\)/)
  assert.match(waiter,/setOpening\(table\)/)
})
