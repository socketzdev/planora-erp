import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"

const root = new URL("../", import.meta.url)
const read = path => readFileSync(new URL(path, root), "utf8")
const uiFiles = readdirSync(new URL("src/components/food/", root))
  .filter(name => name.endsWith(".tsx"))

test("every Food interface uses the shared shadcn palette, without local hex-color forks", () => {
  for (const name of uiFiles) {
    const source = read("src/components/food/" + name)
    const hardcodedColors = [...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)]
    assert.equal(hardcodedColors.length, 0,
      name + " contains hardcoded hex colors; use shadcn semantic tokens")
    assert.doesNotMatch(source, /<button\b/,
      name + " contains raw button elements; use shadcn Button")
  }
})

test("Food theme is complete and isolated, including Radix portals", () => {
  const styles = read("src/styles/food-mobile.css")
  for (const name of ["background","foreground","card","card-foreground",
    "popover","popover-foreground","primary","primary-foreground",
    "secondary","secondary-foreground","muted","muted-foreground",
    "accent","accent-foreground","border","input","ring","sidebar",
    "sidebar-foreground","sidebar-primary","sidebar-primary-foreground",
    "sidebar-accent","sidebar-accent-foreground","sidebar-border","sidebar-ring"]) {
    assert.ok(styles.includes("--" + name + ":"), "missing shadcn token: " + name)
  }
  for (const slot of ["sheet-content","dialog-content","dropdown-menu-content","select-content"])
    assert.ok(styles.includes('[data-slot="' + slot + '"]'),"missing Radix portal theme: " + slot)
  assert.doesNotMatch(styles, /top:\s*64px\s*;/, "legacy sidebar offset should be removed")
})

test("owner dashboard uses canonical shadcn composition and operational data", () => {
  const panel = read("src/components/food/owner-panel.tsx")
  const nav = read("src/components/food/owner-navigation.tsx")
  const workspace = read("src/components/food/food-workspace.tsx")
  for (const part of ["SidebarProvider","SidebarInset","Table","Progress","Card","Badge"])
    assert.match(panel, new RegExp("<" + part + "(?:[\\s/>])"), part + " must render")
  for (const part of ["SidebarHeader","SidebarContent","SidebarFooter","SidebarRail","DropdownMenu","SheetContent"])
    assert.match(nav, new RegExp("<" + part + "(?:[\\s/>])"), part + " must render")
  assert.match(panel, /foodClient\.snapshot/)
  assert.match(panel, /data-food-metrics/)
  assert.match(panel, /data-food-topbar/)
  assert.match(workspace, /company\.role==="owner"\|\|company\.role==="manager"/)
  assert.match(nav, /aria-current=/)
})

test("staff panels preserve UI primitives and transaction handlers", () => {
  for (const path of ["cashier-panel.tsx", "courier-panel.tsx"]) {
    const source = read("src/components/food/" + path)
    for (const part of ["Tabs", "TabsList", "TabsTrigger", "TabsContent"])
      assert.match(source,new RegExp("<"+part+"(?:[\\s/>])"))
  }
  const cashier = read("src/components/food/cashier-panel.tsx")
  assert.match(cashier,/foodClient\.voidPayment/)
  assert.match(cashier,/foodClient\.cashMovement/)
  const courier = read("src/components/food/courier-panel.tsx")
  assert.match(courier,/foodClient\.completeDelivery/)
  assert.match(courier,/foodClient\.failDelivery/)
})

test("Food roles, analytics and delivery entry remain real, isolated and shadcn-native", () => {
  const owner = read("src/components/food/owner-panel.tsx")
  const insight = read("src/components/food/owner-insights.tsx")
  const courier = read("src/components/food/courier-panel.tsx")
  const creator = read("src/components/food/courier-order-creator.tsx")
  const waiter = read("src/components/food/waiter-panel.tsx")
  const orderService = read("server/food-operations.mjs")
  const reader = read("server/food-read.mjs")
  assert.match(owner,/FoodOwnerInsights/)
  const orders=read("src/components/food/owner-orders.tsx")
  assert.match(orders,/submitTableOrder/)
  assert.match(orders,/foodClient\.order/)
  assert.match(orders,/Pedido de mesa/)
  assert.match(insight,/foodClient\.report/)
  assert.match(insight,/foodClient\.recordExpense/)
  assert.match(insight,/ChartContainer/)
  assert.match(insight,/report\?\.popularItems/)
  assert.match(insight,/report\?\.expenses\.totalCents/)
  assert.doesNotMatch(insight,/Math\.random\(/)
  assert.match(courier,/FoodCourierOrderCreator/)
  assert.match(courier,/data-food-courier-tabbar/)
  assert.match(creator,/foodClient\.courierOrderCatalog/)
  assert.match(creator,/foodClient\.deliveryOrder/)
  assert.match(orderService,/body\.channel === 'table' \? SERVICE : body\.channel === 'delivery' \? DELIVERY_CREATORS : COUNTER_CREATORS/)
  assert.match(reader,/foodCourierOrderCatalog/)
  assert.match(waiter,/md:static/)
})

test("restaurant switches remount the entire Food UI and stale snapshots cannot overwrite new data", () => {
  const workspace = read("src/components/food/food-workspace.tsx")
  for (const component of ["FoodOwnerPanel", "FoodWaiterPanel", "FoodCourierPanel", "FoodCashierPanel"]) {
    assert.match(workspace, new RegExp("<" + component + "\\s+key=\\{company\\.id\\}"),
      component + " must reset transient UI state whenever a restaurant changes")
  }
  const owner = read("src/components/food/owner-panel.tsx")
  assert.match(owner, /const requestId=\+\+refreshRequestId\.current/)
  assert.equal((owner.match(/if\(requestId!==refreshRequestId\.current\)return/g) ?? []).length, 2,
    "both successful and failed stale responses must be ignored")
  assert.match(owner, /const requestRef=refreshRequestId/,
    "cleanup must capture the request tracker inside the effect")
  assert.match(owner, /return\(\)=>\{requestRef\.current\+\+\}/,
    "unmount or dependency change must invalidate pending snapshots")
  assert.match(owner, /if\(requestId===refreshRequestId\.current\)setLoading\(false\)/,
    "only the active request may clear the loading indicator")
})
