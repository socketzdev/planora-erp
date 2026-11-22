import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8")
const kinds=["overview","orders","tables","cashier","catalog","inventory","reports","print","team","logs","delivery","waiter"]

test("Food retains twelve original local SVGs for offline illustrated empty states",()=>{
  for(const kind of kinds){
    const path="public/illustrations/food/"+kind+".svg"
    assert.ok(existsSync(new URL("../"+path,import.meta.url)),path)
    const svg=read(path)
    assert.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg,/viewBox="0 0 520 320"/)
    assert.match(svg,/<(?:path|rect|ellipse|circle)\b/)
    assert.ok(svg.length>600,kind+" must be a genuine illustration")
    assert.doesNotMatch(svg,/<script|<foreignObject|javascript:|onload=/i)
  }
})

test("Food artwork is local-only without top hero banners or third-party image requests",()=>{
  const source=read("src/components/food/food-artwork.tsx")
  assert.match(source,/export function FoodEmptyArtwork/)
  assert.match(source,/data-food-art-empty=\{kind\}/)
  assert.match(source,/data-food-illustration=\{kind\}/)
  assert.match(source,/src=\{foodIllustration\(kind\)\}/)
  assert.match(source,/loading="lazy"/)
  assert.match(source,/alt=""/)
  assert.doesNotMatch(source,/FoodPageHero|images\.unsplash\.com|http:\/\/|https:\/\//)
  for(const path of ["owner-panel","waiter-panel","courier-panel","cashier-panel"]){
    const page=read("src/components/food/"+path+".tsx")
    assert.doesNotMatch(page,/FoodPageHero|data-food-page-hero/,path+" still has a banner")
  }
})

test("Owner and waiter tables are square compact shadcn tiles; actions and statuses remain",()=>{
  const owner=read("src/components/food/owner-panel.tsx")
  const waiter=read("src/components/food/waiter-panel.tsx")
  const styles=read("src/styles/food-mobile.css")
  for(const [name,source] of [["owner",owner],["waiter",waiter]]){
    assert.match(source,/data-food-table-grid data-food-square-tables/,name)
    assert.match(source,/grid-cols-3/,name)
    assert.match(source,/min-\[390px\]:grid-cols-4/,name)
    assert.match(source,/sm:grid-cols-5/,name)
    assert.match(source,/lg:grid-cols-7/,name)
    assert.match(source,/xl:grid-cols-9/,name)
    assert.match(source,/aspect-square/,name)
    assert.match(source,/data-food-table=\{table\.checkId/,name)
  }
  assert.match(owner,/data-food-table-action=\{table\.checkId\?"view":"open"\}/)
  assert.match(owner,/foodClient\.check\(companyId,\{/)
  assert.match(owner,/if\(table\.checkId\)\{setSheetTableNumber\(table\.number\);setSheetView\("orders"\);setShowOrderComposer\(false\);setSheetError\(""\);setViewing\(table\.checkId\)\}/)
  assert.match(owner,/onSelect=\{\(\)=>\{setClosingError\(""\);setClosing\(table\.checkId\)\}\}/)
  assert.match(owner,/disabled=\{disabled\}/)
  assert.match(waiter,/disabled=\{!table\.checkId&&!canDraft\}/)
  assert.match(waiter,/setSelectedTableId\(table\.id\)/)
  assert.match(styles,/\[data-food-square-tables\]/)
  assert.match(styles,/aspect-ratio: 1 \/ 1/)
})

test("Food uses native Apple typography locally, leaving Superadmin and printed receipts unchanged",()=>{
  const css=read("src/styles/food-mobile.css")
  const root=read("src/index.css")
  assert.match(css,/\[data-planora-food\]/)
  assert.match(css,/--font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display"/)
  assert.match(css,/font-family: var\(--font-sans\)/)
  assert.match(css,/-webkit-font-smoothing: antialiased/)
  assert.match(css,/body:has\(\[data-planora-food\]\) \[data-slot="sheet-content"\]/)
  assert.match(css,/font-family: ui-monospace, monospace !important/)
  assert.doesNotMatch(root,/SF Pro Display/)
})

test("Operational empty states still have illustrations and factual copy",()=>{
  const checks=[
    ["src/components/food/owner-panel.tsx",'FoodEmptyArtwork kind="orders"'],
    ["src/components/food/owner-orders.tsx",'FoodEmptyArtwork kind="orders"'],
    ["src/components/food/owner-setup.tsx",'FoodEmptyArtwork kind="catalog"'],
    ["src/components/food/owner-inventory.tsx",'FoodEmptyArtwork kind="inventory"'],
    ["src/components/food/owner-reports.tsx",'FoodEmptyArtwork kind="reports"'],
    ["src/components/food/owner-print.tsx",'FoodEmptyArtwork kind="print"'],
    ["src/components/food/courier-panel.tsx",'FoodEmptyArtwork kind="delivery"'],
    ["src/components/food/waiter-panel.tsx",'FoodEmptyArtwork kind="tables"'],
  ]
  for(const [p,required] of checks)assert.ok(read(p).includes(required),p)
})
