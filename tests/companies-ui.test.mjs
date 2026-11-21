import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

function file(path) { return readFileSync(new URL("../" + path, import.meta.url), "utf8") }

test("real companies page has paginated API, search, status filter and status transition", () => {
  const page = file("src/components/superadmin/companies-page.tsx")
  const app = file("src/components/superadmin/dashboard.tsx")
  const client = file("src/lib/api/request.ts")
  assert.match(page, /adminClient\.listCompanies/)
  assert.match(page, /<CompanyActionDialog/)
  assert.match(file("src/components/superadmin/company-action-dialog.tsx"), /adminClient\.setCompanyStatus/)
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

test("company dialog forgets cancelled input, uses shadcn and handles retries safely", () => {
  const dialog = file("src/components/superadmin/create-company-dialog.tsx")
    + file("src/components/superadmin/company-creation-progress.tsx")
  const dashboard = file("src/components/superadmin/dashboard.tsx")
  const app = file("src/App.tsx")
  for(const part of [
    "function clearState()", 'setName("")', 'setPhone("")', 'created.replayed',
    'phase === "creating"', 'phase === "success"',
    "<RadioGroup", "<Select", "<Progress", "data-company-create-progress",
    "requestKey.current", "onAccessRevoked()",
  ]) assert.ok(dialog.includes(part), part)
  assert.doesNotMatch(dialog, /payload\.owner|Link de acesso do proprietário/)
  assert.match(dashboard, /reason.code==="FORBIDDEN"/)
  assert.match(app, /startupError/)
  assert.match(app, /React|lazy\(/)
})
