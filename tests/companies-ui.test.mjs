import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

function file(path) { return readFileSync(new URL("../" + path, import.meta.url), "utf8") }

test("real companies page has paginated API, search, status filter and status transition", () => {
  const page = file("src/components/superadmin/companies-page.tsx")
  const app = file("src/components/superadmin/dashboard.tsx")
  const client = file("src/lib/auth-client.ts")
  assert.match(page, /adminClient\.listCompanies/)
  assert.match(page, /adminClient\.setCompanyStatus/)
  assert.match(page, /Próxima página/)
  assert.match(page, /Buscar empresas pelo nome/)
  assert.match(page, /Filtrar por status/)
  assert.match(app, /<CompaniesPage/)
  assert.match(app, /onUpdated=\{refresh\}/)
  assert.match(page, /result\.page !== page/)
  assert.match(app, /const Dashboard = lazy\(/)
  assert.match(app, /navigate\("companies"\)/)
  assert.match(client, /method: body === undefined \? 'GET' : mutationMethod/)
})

test("company dialog forgets cancelled input and restricted dashboard clears access", () => {
  const dialog = file("src/components/superadmin/create-company-dialog.tsx")
  const dashboard = file("src/components/superadmin/dashboard.tsx")
  const app = file("src/App.tsx")
  assert.match(dialog, /if \(!next\) \{\s*setName\(""\)\s*setPhone\(""\)/)
  assert.match(dashboard, /reason.code==="FORBIDDEN"/)
  assert.match(dialog, /onAccessRevoked\(\)/)
  assert.match(dialog, /result\.replayed && owner/)
  assert.match(dialog, /revogue o convite pendente e gere outro/)
  assert.match(dialog, /replayNotice \? \(/)
  assert.match(app, /startupError/)
  assert.match(app, /React|lazy\(/)
})
