import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const load = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8")

test("Efferd sidebar groups and collapsible submenu use real shadcn components", () => {
  const sidebar = load("src/components/app-sidebar.tsx")
  const navGroup = load("src/components/nav-group.tsx")
  const nav = load("src/components/app-shared.tsx")
  assert.match(sidebar, /<Sidebar\b/)
  assert.match(sidebar, /<SidebarContent\b/)
  assert.match(sidebar, /<SidebarFooter\b/)
  assert.match(sidebar, /<SidebarRail\s*\/>/)
  assert.match(navGroup, /<Collapsible\b/)
  assert.match(navGroup, /<CollapsibleTrigger\b/)
  assert.match(navGroup, /<SidebarMenuSub\b/)
  assert.match(nav, /subItems:/)
  assert.match(nav, /Todas as empresas/)
  assert.match(nav, /Criar empresa/)
  assert.match(sidebar, /data-planora-sidebar-highlight/)
  assert.match(sidebar, /event\.key\.toLowerCase\(\) === "k"/)
  assert.match(sidebar, /if \(isMobile\) setOpenMobile\(false\)/)
})

test("superadmin sidebar has no Planora Food and preserves actual navigation", () => {
  const sidebar = load("src/components/app-sidebar.tsx")
  const nav = load("src/components/app-shared.tsx")
  const group = load("src/components/nav-group.tsx")
  assert.doesNotMatch(sidebar + nav + group, /Planora Food|Restaurantes e delivery/)
  assert.match(nav, /section: "overview"/)
  assert.match(nav, /section: "companies"/)
  assert.match(nav, /disabled: true/)
  assert.match(sidebar, /onCreate/)
})
