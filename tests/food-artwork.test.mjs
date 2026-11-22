import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"

const read=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8")
const kinds=["overview","orders","tables","cashier","catalog","inventory","reports","print","team","logs","delivery","waiter"]

test("Food artworks are actual local, loadable and responsive vector illustrations",()=>{
  for(const kind of kinds){
    const path="public/illustrations/food/"+kind+".svg"
    assert.ok(existsSync(new URL("../"+path,import.meta.url)),path)
    const svg=read(path)
    assert.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg,/viewBox="0 0 520 320"/)
    assert.match(svg,/<(?:path|rect|ellipse|circle)\b/)
    assert.ok(svg.length>600,kind+" should be drawn, not an empty placeholder")
    assert.doesNotMatch(svg,/<script|<foreignObject|javascript:|onload=/i)
  }
})

test("Food illustration component has photo source provenance and reliable local fallback",()=>{
  const code=read("src/components/food/food-artwork.tsx")
  for(const kind of kinds)assert.match(code,new RegExp(kind+':\\{label:'),kind)
  assert.match(code,/data-food-page-hero=\{kind\}/)
  assert.match(code,/data-food-art-empty=\{kind\}/)
  assert.match(code,/onError=\{event=>/)
  assert.match(code,/foodIllustration\(kind\)/)
  assert.match(code,/preferIllustration/)
  assert.match(code,/loading="lazy"/)
  assert.match(code,/Unsplash/)
  assert.doesNotMatch(code,/Math\.random|<iframe|srcSet=.*random|\/api\/images/)
})

test("Owner screens use all ten modules; waiter, courier and cashier keep independent mobile artworks",()=>{
  const owner=read("src/components/food/owner-panel.tsx")
  const waiter=read("src/components/food/waiter-panel.tsx")
  const courier=read("src/components/food/courier-panel.tsx")
  const cashier=read("src/components/food/cashier-panel.tsx")
  assert.match(owner,/FoodPageHero kind=\{ownerArtwork\[tab\]\}/)
  for(const kind of kinds.filter(x=>!["delivery","waiter"].includes(x)))
    assert.match(owner,new RegExp(':"'+kind+'"'),kind+" missing owner artwork")
  assert.match(waiter,/<FoodPageHero kind="waiter" compact\/>/)
  assert.match(courier,/<FoodPageHero kind="delivery" compact\/>/)
  assert.match(cashier,/role==="cashier"&&<FoodPageHero kind="cashier" compact\/>/)
  assert.match(owner,/data-food-page="owner"/)
  assert.match(waiter,/data-planora-food-mobile="waiter"/)
  assert.match(courier,/data-planora-food-mobile="courier"/)
})

test("Operational empty states retain helpful copy instead of fake sales or products",()=>{
  const checks=[
    ["src/components/food/owner-panel.tsx","FoodEmptyArtwork kind=\"orders\""],
    ["src/components/food/owner-orders.tsx","FoodEmptyArtwork kind=\"orders\""],
    ["src/components/food/owner-setup.tsx","FoodEmptyArtwork kind=\"catalog\""],
    ["src/components/food/owner-inventory.tsx","FoodEmptyArtwork kind=\"inventory\""],
    ["src/components/food/owner-reports.tsx","FoodEmptyArtwork kind=\"reports\""],
    ["src/components/food/owner-print.tsx","FoodEmptyArtwork kind=\"print\""],
    ["src/components/food/courier-panel.tsx","FoodEmptyArtwork kind=\"delivery\""],
    ["src/components/food/waiter-panel.tsx","FoodEmptyArtwork kind=\"tables\""],
  ]
  for(const [path,content] of checks)assert.ok(read(path).includes(content),path)
})
