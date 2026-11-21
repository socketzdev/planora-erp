import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const neutralFiles = [
  "src/components/app-sidebar.tsx",
  "src/components/app-shared.tsx",
  "src/components/dashboard.tsx",
  "src/components/recent-conversations.tsx",
  "src/components/support-activity.tsx",
  "src/components/stats.tsx",
  "src/components/superadmin/companies-page.tsx",
  "src/components/superadmin/company-directory.tsx",
]

test("Branding de produtos aparece somente no seletor explícito de criação", () => {
  for (const path of neutralFiles) {
    const content = readFileSync(new URL("../" + path, import.meta.url), "utf8")
    assert.doesNotMatch(content, /\bPlanora Food\b|\bRestaurantes e delivery\b|>Food<|\bsistema Food\b/i, path)
  }
  const modal = readFileSync(new URL("../src/components/superadmin/create-company-dialog.tsx", import.meta.url), "utf8")
  assert.match(modal, /Planora Food/)
  assert.match(modal, /Planora Serviços/)
  assert.match(modal, /Planora Comércio/)
  assert.match(modal, /Planora Imóveis/)
  assert.match(modal, /products\.filter\(item => !item\.available\)/)
  assert.equal([...modal.matchAll(/<RadioGroupItem\b/g)].length, 1)
  assert.match(modal, /<RadioGroupItem\b[^>]*value="food"/)
})
