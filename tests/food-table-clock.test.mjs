import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import ts from "typescript"

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")
const compiled=ts.transpileModule(read("src/components/food/table-clock.ts"),{
  compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}
}).outputText
const {formatFoodTableTime}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"))

test("table clock formats elapsed duration with 00:00 at opening and HH:MM afterwards",()=>{
  const now=Date.UTC(2026,10,22,16,30,0)
  assert.equal(formatFoodTableTime(now,now),"00:00")
  assert.equal(formatFoodTableTime(now-59_000,now),"00:00")
  assert.equal(formatFoodTableTime(now-60_000,now),"00:01")
  assert.equal(formatFoodTableTime(now-59*60_000,now),"00:59")
  assert.equal(formatFoodTableTime(now-60*60_000,now),"01:00")
  assert.equal(formatFoodTableTime(now-90*60_000,now),"01:30")
  assert.equal(formatFoodTableTime(now-125*60_000,now),"02:05")
  assert.equal(formatFoodTableTime(now+30_000,now),"00:00")
  assert.equal(formatFoodTableTime(null,now),"Horário indisponível")
  assert.equal(formatFoodTableTime(undefined,now),"Horário indisponível")
  assert.equal(formatFoodTableTime(Infinity,now),"Horário indisponível")
})

test("clock runs on both owner and waiter occupied tiles, after the guest name",()=>{
  for(const page of ["owner-panel.tsx","waiter-panel.tsx"]){
    const source=read("src/components/food/"+page)
    assert.match(source,/import \{ formatFoodTableTime \} from "\.\/table-clock"/)
    assert.match(source,/data-food-table-timer/)
    assert.match(source,/items-center justify-center/)
    assert.match(source,/text-center/)
    assert.match(source,/inline-flex w-full items-center justify-center/)
    assert.match(source,/formatFoodTableTime\(table\.openedAt,clock\)/)
    assert.match(source,/table\.guestName\?\?"Comanda aberta"/)
    assert.doesNotMatch(source,/bg-red-600|bg-emerald-600/)
    assert.match(source,/data-food-table-check/)
    assert.match(source,/bg-red-200\/75/)
    assert.match(source,/bg-emerald-200\/75/)
    const tile=source.slice(source.indexOf("data-food-table-grid data-food-square-tables"))
    assert.ok(tile.indexOf("guestName")<tile.indexOf("data-food-table-timer"),"clock must follow check customer name")
  }
  assert.match(read("src/components/food/owner-panel.tsx"),/setInterval\(\(\)=>setClock\(Date\.now\(\)\),30000\)/)
  const waiter=read("src/components/food/waiter-panel.tsx")
  assert.match(waiter,/window\.setInterval\(tick,30000\)/)
  assert.match(waiter,/window\.clearInterval\(timer\)/)
})
