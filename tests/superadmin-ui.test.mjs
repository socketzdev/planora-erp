import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const visibleSuperadminFiles = [
  "src/components/app-sidebar.tsx",
  "src/components/app-shared.tsx",
  "src/components/dashboard.tsx",
  "src/components/recent-conversations.tsx",
  "src/components/support-activity.tsx",
  "src/components/stats.tsx",
  "src/components/superadmin/create-company-dialog.tsx",
  "src/components/superadmin/companies-page.tsx",
]

test("Superadmin não mostra nomes de produtos específicos", () => {
  for (const path of visibleSuperadminFiles) {
    const content = readFileSync(new URL("../" + path, import.meta.url), "utf8")
    assert.doesNotMatch(content, /\bPlanora Food\b|\bRestaurantes e delivery\b|>Food<|\bsistema Food\b/i, path)
  }
})
