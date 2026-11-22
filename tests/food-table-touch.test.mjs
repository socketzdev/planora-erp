import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")

test("owner and waiter table squares are moderately larger and have no decorative status dot",()=>{
  const owner=read("src/components/food/owner-panel.tsx")
  const waiter=read("src/components/food/waiter-panel.tsx")
  for(const code of [owner,waiter]){
    assert.match(code,/data-food-table-grid data-food-square-tables/)
    assert.match(code,/grid-cols-3 gap-2\.5 sm:grid-cols-4 sm:gap-3/)
    assert.match(code,/rounded-\[18px\]/)
    assert.match(code,/data-food-table-check/)
    assert.match(code,/bg-red-100\/90/)
    assert.match(code,/text-red-950/)
    assert.match(code,/data-food-table-timer/)
    assert.doesNotMatch(code,/absolute left-2 top-2 size-2 rounded-full/)
  }
})

test("tapping anywhere on an owner table opens its actual stateful operation",()=>{
  const source=read("src/components/food/owner-panel.tsx")
  assert.match(source,/data-food-table-action=\{table\.checkId\?"view":"open"\}/)
  assert.match(source,/if\(table\.checkId\)\{setShowOrderComposer\(false\);setViewing\(table\.checkId\)\}/)
  assert.match(source,/else \{setOpening\(table\);setGuestName\(""\);setOpeningError\(""\)\}/)
  assert.match(source,/aria-label=\{table\.checkId\?"Abrir comanda da mesa "\+table\.number:"Abrir mesa "\+table\.number\}/)
  assert.match(source,/foodClient\.check\(companyId,\{/)
  assert.match(source,/checkId:crypto\.randomUUID\(\)/)
  assert.match(source,/idempotencyKey:crypto\.randomUUID\(\)/)
  assert.match(source,/disabled=\{!table\.checkId&&disabled\}/)
  assert.match(source,/openLock\.current/)
  assert.match(source,/onSubmit=\{event=>\{event\.preventDefault\(\);void openTableCheck\(\)\}\}/)
  assert.match(source,/guestName\.trim\(\)\.length<2/)
  assert.match(source,/onClick=\{\(\)=>\{setClosing\(viewing\);setViewing\(null\);setShowOrderComposer\(false\)\}\}/)
  assert.match(source,/Ir ao caixa/)
  assert.match(source,/FoodCheckHistoryPanel/)
})

test("owner quick order is real, validates quantities and requires deliberate review",()=>{
  const source=read("src/components/food/table-order-composer.tsx")
  assert.match(source,/data-food-table-order-composer/)
  assert.match(source,/foodClient\.order\(companyId,\{/)
  assert.match(source,/idempotencyKey:crypto\.randomUUID\(\)/)
  assert.match(source,/confirmed:true/)
  assert.match(source,/data-food-table-order-review/)
  assert.match(source,/data-food-table-order-confirm/)
  assert.match(source,/reviewing/)
  assert.match(source,/lock\.current/)
  assert.match(source,/Number\.ofProducts|numberOfProducts/)
  assert.match(source,/>=30/)
  assert.match(source,/Math\.min\(99/)
  assert.match(source,/stockAvailable!==false&&product\.stockAvailable!==0/)
  assert.match(source,/maxLength=\{160\}/)
  assert.match(source,/onChanged\(\)/)
  assert.doesNotMatch(source,/window\.alert|setTimeout|document\.write/)
})

test("waiter touch actions still support open free tables, occupied orders and offline drafts",()=>{
  const source=read("src/components/food/waiter-panel.tsx")
  assert.match(source,/data-food-table-action=\{table\.checkId\?"order":"open"\}/)
  assert.match(source,/setSelectedTableId\(table\.id\)/)
  assert.match(source,/if\(table\.checkId\)setTab\("order"\)/)
  assert.match(source,/else \{setOpening\(table\);setGuestName\(""\)\}/)
  assert.match(source,/enqueueFoodCommand/)
  assert.match(source,/registerFoodOfflineShell/)
  assert.match(source,/data-food-table-check/)
})
