import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8")
const shell = read("src/components/app-shell.tsx")
const header = read("src/components/app-header.tsx")
const nav = read("src/components/mobile-tab-bar.tsx")
const mobileEntry = read("src/styles/ios-mobile.css")
const mobile = [...mobileEntry.matchAll(/@import "\.\/([^"]+)";/g)]
  .map(([, filename]) => read("src/styles/" + filename))
  .join("\n")
const directory = read("src/components/superadmin/company-directory.tsx")
const index = read("src/index.css")
const viewport = read("index.html")

test("Apple system typography reaches all mobile text without embedding font files", () => {
  assert.match(mobile, /--planora-ios-font: -apple-system, BlinkMacSystemFont, "SF Pro Text"/)
  assert.match(mobile, /"SF Pro Display", system-ui, "Helvetica Neue", Arial, sans-serif/)
  assert.match(mobile, /body,\s*body \* \{\s*font-family: var\(--planora-ios-font\) !important;/)
  assert.match(mobile, /body :is\(code, pre, kbd, samp, \.font-mono\)/)
  assert.match(mobile, /font-family: var\(--planora-ios-mono\) !important;/)
  assert.match(mobile, /font-optical-sizing: auto/)
  assert.match(mobile, /font-kerning: normal/)
  assert.doesNotMatch(mobile, /@font-face|\.woff2?|\.ttf|\.otf/)
  assert.ok(!index.includes("--planora-ios-font"), "Desktop/global index CSS must not define mobile font tokens")
})

test("all iOS stylesheet rules are truly contained in mobile-only media blocks", () => {
  // Merely finding one mobile @media doesn't prove later rules are mobile-only.
  // Check every top-level block and its balanced braces independently.
  let rest = mobile.replace(/\/\*[\s\S]*?\*\//g, "").trim()
  let blocks = 0
  while (rest) {
    const header = /^@media \(max-width: (?:767|480|400|359)px\)(?: and \([^)]*\))?\s*\{/.exec(rest)
    assert.ok(header, "Unexpected unscoped CSS: " + rest.slice(0, 90))
    let depth = 1
    let cursor = header[0].length
    for (; cursor < rest.length && depth > 0; cursor++) {
      if (rest[cursor] === "{") depth++
      if (rest[cursor] === "}") depth--
    }
    assert.equal(depth, 0, "Unbalanced mobile CSS block")
    rest = rest.slice(cursor).trim()
    blocks++
  }
  assert.ok(blocks >= 7)
})

test("all iPhone visual CSS is gated below the unchanged desktop breakpoint", () => {
  assert.match(mobile, /@media \(max-width: 767px\) \{/)
  assert.match(mobile, /@media \(max-width: 767px\) and \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(mobile, /@media \(min-width:/)
  assert.match(index, /@import "\.\/styles\/ios-mobile\.css";/)
  assert.match(viewport, /viewport-fit=cover/)
  assert.match(viewport, /theme-color" content="#ffffff" media="\(min-width: 768px\)"/)
  assert.match(viewport, /theme-color" content="#f5f5f7" media="\(max-width: 767px\)"/)
  assert.match(shell, /\[zoom:1\.05\] max-md:w-full max-md:\[zoom:1\]/)
  assert.match(shell, /md:peer-data-\[variant=inset\]:ml-0/)
  assert.match(shell, /data-planora-ios-mobile/)
})

test("mobile uses existing authenticated routes and sidebar, never a second navigation system", () => {
  for (const item of ["overview", "companies", "reports", "billing"]) {
    assert.ok(nav.includes('section: "' + item + '"'), item)
  }
  assert.match(nav, /setOpenMobile\(true\)/)
  assert.match(nav, /onNavigate\(section\)/)
  assert.match(nav, /aria-current=\{selected \? "page" : undefined\}/)
  assert.match(nav, /aria-expanded=\{openMobile\}/)
  assert.match(nav, /min-h-\[51px\]/)
  assert.match(nav, /md:hidden/)
})

test("no duplicate notification polling, desktop header and desktop inset preserved", () => {
  assert.equal((header.match(/<NotificationCenter /g) ?? []).length, 1)
  assert.equal((header.match(/<NavUser /g) ?? []).length, 1)
  assert.match(header, /Recolher ou expandir navegação/)
  assert.match(header, /hidden text-muted-foreground md:inline/)
  assert.match(header, /max-md:backdrop-blur-xl/)
  assert.match(shell, /<AppSidebar \{\.\.\.props\} \/>/)
  assert.match(shell, /<SidebarInset/)
  assert.match(shell, /<MobileTabBar activeSection=\{props\.activeSection\} onNavigate=\{props\.onNavigate\}/)
})

test("mobile safe areas, touch controls and auth/tenant scoping are explicit", () => {
  for (const token of [
    "safe-area-inset-bottom", "safe-area-inset-top",
    'data-planora-ios-tabbar', 'data-planora-ios-auth', 'data-planora-ios-login',
    'data-planora-ios-tenant', 'data-planora-notifications',
    'data-company-create-wizard', 'font-size: 16px', 'min-height: 44px',
  ]) assert.ok(mobile.includes(token), token)
  assert.match(read("src/App.tsx"), /data-planora-ios-auth/)
  assert.match(read("src/components/login-form.tsx"), /data-planora-ios-login/)
  assert.match(read("src/components/tenant/tenant-workspace.tsx"), /data-planora-ios-tenant/)
})

test("iPhone company list is native-sized while desktop table stays available", () => {
  const companies = read("src/components/superadmin/companies-page.tsx")
  const card = directory.slice(directory.indexOf("data-planora-company-mobile-list"),
    directory.indexOf('data-planora-company-desktop-table'))
  assert.match(directory, /space-y-3 md:hidden" data-planora-company-mobile-list/)
  assert.match(directory, /hidden[^"]*md:block"\s+data-planora-company-desktop-table/)
  assert.match(directory, /<Table className="min-w-\[740px\]">/)
  for (const token of ["onOpenDetails(company.id)", "<CompanyRowActions"]) assert.ok(card.includes(token), token)
  for (const token of ["onEdit(company)", "onInspect(company)", "onAction(company, action)",
    "whatsappChatUrl(company.phone)", "!readOnly"]) assert.ok(directory.includes(token), token)
  assert.match(mobile, /\[data-planora-company-mobile-actions\] \[data-company-row-action\]/)
  assert.match(mobile, /min-height: 44px/)
  assert.match(mobile, /textarea:focus/)
  assert.match(mobile, /prefers-reduced-transparency/)
  assert.match(mobile, /-webkit-backdrop-filter: none/)
  assert.match(mobile, /background: #f5f5f7/)
  assert.match(mobile, /\[data-sidebar="sidebar"\]\[data-mobile="true"\] \[data-sidebar="menu"\]/)
  assert.match(mobile, /\[data-slot="switch"\]\[data-state="checked"\]/)
  assert.match(mobile, /\[data-slot="switch-thumb"\]\[data-state="checked"\]/)
  assert.match(mobile, /prefers-contrast: more/)
})

test("companies filters, actions, table and pagination share one responsive layout", () => {
  const companies = read("src/components/superadmin/companies-page.tsx")
  assert.match(companies, /data-planora-company-toolbar="true"/)
  assert.match(companies, /grid-cols-1 gap-2/)
  assert.ok(companies.includes('md:grid-cols-[minmax(0,1fr)_190px]'))
  assert.ok(companies.includes('data-planora-company-tools="true"'))
  assert.match(companies, /data-planora-company-count="true"/)
  assert.match(directory, /data-planora-company-mobile-actions="true"/)
  assert.match(directory, /data-planora-company-metadata="true"/)
  assert.ok(directory.includes('data-planora-company-metadata="true"'))
  assert.match(companies, /data-planora-company-footer="true"/)
  assert.match(companies, /aria-label="Paginação de empresas"/)
  assert.match(companies, /data-planora-company-empty="true"/)
  // The API, filtering, export endpoint, pagination and mutation handlers stay real.
  for (const token of [
    "adminClient.listCompanies({ search: debouncedQuery, status, page, limit: 20 })",
    '"/api/admin/companies/export.csv"',
    "changeQuery(event.target.value)",
    "changeStatus(value as CompanyStatusFilter)",
    "setReload(value => value + 1)",
    "onOpenDetails={onOpenDetails}",
    "onEdit={setEditing}",
    "onInspect={setDetailsCompany}",
    "setPending({ company, action })",
    "onCreate",
    "!readOnly",
    "<CompanyActionDialog",
    "setPage(value => Math.max(1, value - 1))",
    "setPage(value => value + 1)",
  ]) assert.ok(companies.includes(token), token)
  assert.match(directory, /hidden[^"]*md:block"\s+data-planora-company-desktop-table/)
  assert.match(directory, /<Table className="min-w-\[740px\]">/)
})

test("screenshot-inspired company KPIs use live overview data and preserve real operations", () => {
  const companies = read("src/components/superadmin/companies-page.tsx")
  const parent = read("src/components/superadmin/dashboard.tsx")
  assert.match(parent, /summary=\{overview\?\.summary \?\? null\}/)
  assert.match(companies, /summary: AdminOverview\["summary"\] \| null/)
  assert.match(companies, /summary\?\.totalCompanies \?\? null/)
  assert.match(companies, /summary\?\.activeCompanies \?\? null/)
  assert.match(companies, /summary\?\.inactiveCompanies \?\? null/)
  assert.match(companies, /summary\.totalCompanies - summary\.notConfiguredCompanies/)
  assert.match(companies, /data-planora-company-metrics="true"/)
  assert.match(companies, /data-planora-company-stat=\{metric\.key\}/)
  assert.match(companies, /metric\.value === null \? "—"/)
  assert.match(companies, /data-planora-company-directory="true"/)
  assert.match(companies, /data-planora-company-tools="true"/)
  assert.match(directory, /<CompanyActionsMenu/)
  assert.match(read("src/components/superadmin/company-actions-menu.tsx"), /"Desativar empresa" : "Ativar empresa"/)
  assert.match(directory, /aria-label=\{"Ver estrutura de " \+ company\.name\}/)
  assert.match(directory, /aria-label=\{"Abrir detalhes de " \+ company\.name\}/)
  assert.match(directory, /<Table className="min-w-\[740px\]">/)
  assert.match(companies, /aria-label="Paginação de empresas"/)
  assert.doesNotMatch(companies, /CNPJ 12\.345|[\+]20%|mock-company/i)
})

test("iOS visual theme reaches portal-hosted dialogs, select menus and Security grouping", () => {
  const dialog = read("src/components/ui/dialog.tsx")
  const security = read("src/components/superadmin/security-page.tsx")
  assert.match(dialog, /data-planora-ios-dialog/)
  assert.match(mobile, /\[data-planora-ios-dialog\] \:is\(/)
  assert.match(mobile, /\[data-slot="dropdown-menu-content"\]/)
  assert.match(mobile, /\[data-slot="select-content"\]/)
  assert.match(mobile, /\[data-slot="dropdown-menu-item"\]/)
  assert.match(mobile, /\[data-slot="select-item"\]/)
  assert.match(mobile, /\[data-planora-ios-dialog\]\[data-company-create-wizard\]/)
  assert.match(security, /data-planora-ios-settings-nav/)
  assert.match(mobile, /\[data-planora-ios-settings-nav\] a/)
  assert.match(mobile, /\[data-planora-ios-tabbar\] button\[aria-current="page"\]/)
  for (const section of ["security-mfa", "security-whatsapp", "security-password", "security-sessions"]) {
    assert.ok(security.includes("#"+section), section)
  }
})

test("typing, More drawer and notifications keep all iPhone controls reachable", () => {
  const sidebar = read("src/components/app-sidebar.tsx")
  assert.match(mobile, /body:has\(input:not\(\[type="checkbox"\], \[type="radio"\], \[type="file"\], \[type="range"\]\):focus/)
  assert.match(mobile, /visibility: hidden/)
  assert.match(mobile, /pointer-events: none/)
  assert.match(sidebar, /aria-label="Fechar menu"/)
  assert.match(sidebar, /md:hidden/)
  assert.match(sidebar, /setOpenMobile\(false\)/)
  assert.match(mobile, /\[data-planora-notifications\] > button/)
  assert.match(mobile, /width: 44px/)
  assert.match(mobile, /height: 44px/)
  assert.match(mobile, /\[data-size="icon-lg"\]/)
})

test("visual-only scope keeps API, authorization and provisioning outside the diff", () => {
  assert.doesNotMatch(mobile, /fetch\(|localStorage|Bearer|api\/admin/)
  assert.doesNotMatch(nav, /fetch\(|localStorage|adminClient|tenantClient/)
})


test("iPhone notification trigger has same glass surface as refresh, not a transparent Radix slot", () => {
  const notifications = read("src/components/notification-center.tsx")
  assert.match(notifications, /data-planora-notification-bell/)
  assert.match(notifications, /max-md:bg-white\/90/)
  assert.match(notifications, /max-md:size-11/)
  assert.match(header, /data-planora-header-actions/)
  assert.match(header, /data-planora-header-title/)
  assert.match(header, /max-md:size-11/)
  assert.match(mobile, /:is\(\[data-slot="button"\], \[data-planora-notification-bell\]\)/)
  // The first mobile header container must be valid JSX, not a missing > after an edit.
  assert.match(header, /max-md:flex-1 max-md:gap-2">/)
})

test("320–767px responsive contract prevents hard-coded wide page and pagination layouts", () => {
  const dashboard = read("src/components/dashboard.tsx")
  const reports = read("src/components/superadmin/reports-page.tsx")
  const billing = read("src/components/superadmin/billing-page.tsx")
  const companies = read("src/components/superadmin/companies-page.tsx")
  const user = read("src/components/nav-user.tsx")
  for (const page of [dashboard, reports, billing]) {
    assert.match(page, /data-planora-ios-kpis="true"/)
  }
  assert.match(billing, /data-planora-billing-pagination="true"/)
  assert.match(companies, /data-planora-company-pagination="true"/)
  assert.match(mobile, /@media \(max-width: 480px\)/)
  assert.match(mobile, /@media \(max-width: 400px\)/)
  assert.match(mobile, /@media \(max-width: 359px\)/)
  assert.match(mobile, /\[data-planora-ios-kpis\] > \*/)
  assert.match(mobile, /grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(mobile, /\[data-planora-ios-tenant\] > header > div > div:last-child/)
  assert.match(user, /data-planora-header-user-label="true"/)
  assert.match(mobile, /\[data-planora-header-user-label\]/)
  assert.match(mobile, /-webkit-line-clamp: 2/)
  assert.match(mobile, /overflow-wrap: anywhere/)
  assert.doesNotMatch(mobile, /@media \(min-width:/)
})


test("native iOS content material is grouped, while Liquid Glass belongs to navigation", () => {
  const pages = new Map([
    ["src/components/dashboard.tsx", "overview"],
    ["src/components/superadmin/companies-page.tsx", "companies"],
    ["src/components/superadmin/reports-page.tsx", "reports"],
    ["src/components/superadmin/billing-page.tsx", "billing"],
    ["src/components/superadmin/security-page.tsx", "security"],
    ["src/components/superadmin/platform-team-page.tsx", "team"],
    ["src/components/superadmin/integrations-page.tsx", "integrations"],
    ["src/components/superadmin/company-details-page.tsx", "company-details"],
  ])
  for (const [path, key] of pages) {
    assert.ok(read(path).includes('data-planora-ios-page="' + key + '"'), path)
  }
  assert.match(mobile, /--planora-ios-canvas: #f2f2f7/)
  assert.match(mobile, /--planora-ios-surface: #fff;/)
  assert.match(mobile, /\[data-planora-ios-mobile\] \[data-planora-ios-page\] \[data-slot="card"\]/)
  assert.match(mobile, /background: var\(--planora-ios-surface\)/)
  assert.match(mobile, /\[data-planora-ios-tabbar\] button\[aria-current="page"\] \[data-ios-tab-icon\]/)
  assert.match(nav, /data-ios-tab-icon="true"/)
  assert.match(nav, /aria-current=\{moreSelected \? "page" : undefined\}/)
})

test("iPhone dialogs and real invitation routes use mobile sheets and grouped content", () => {
  const invited = read("src/components/superadmin/accept-platform-invitation.tsx")
  const teamInvite = read("src/components/tenant/accept-invite.tsx")
  const details = read("src/components/superadmin/company-details-page.tsx")
  const invitations = read("src/components/superadmin/platform-invitations-panel.tsx")
  const team = read("src/components/tenant/team-management.tsx")
  assert.match(invited, /data-planora-ios-invite="true"/)
  assert.match(teamInvite, /data-planora-ios-invite="true"/)
  assert.match(details, /data-planora-ios-page="company-details"/)
  assert.match(invitations, /data-planora-ios-group="invitations"/)
  assert.match(team, /data-planora-ios-group="tenant-team"/)
  assert.match(mobile, /\[data-planora-ios-dialog\]:not\(\[data-company-create-wizard\]\)/)
  assert.match(mobile, /\[data-planora-ios-dialog\]\[data-company-create-wizard\]/)
  assert.match(mobile, /translate: -50% 0/)
  assert.match(mobile, /padding-bottom: calc\(12px \+ env\(safe-area-inset-bottom, 0px\)\)/)
  assert.match(mobile, /max-height: calc\(100dvh - env\(safe-area-inset-top, 0px\)\)/)
})

test("iOS touch targets retain real-sized controls and native switch proportions", () => {
  assert.match(mobile, /\[data-slot="button"\]\[data-size="icon-xs"\]/)
  assert.match(mobile, /\[data-sidebar="menu-action"\]/)
  assert.match(mobile, /width: 44px/)
  assert.match(mobile, /height: 44px/)
  assert.match(mobile, /\[data-slot="switch"\]::after/)
  assert.match(mobile, /inset: -7px 0/)
  assert.match(mobile, /width: 51px/)
  assert.match(mobile, /height: 31px/)
})

test("Apple accessibility preferences remain respected for glass, animation and touch", () => {
  assert.match(mobile, /prefers-reduced-transparency: reduce/)
  assert.match(mobile, /prefers-reduced-motion: reduce/)
  assert.match(mobile, /\[data-planora-notifications\] \[data-slot="sheet-header"\]/)
  assert.match(mobile, /\[data-slot="dropdown-menu-content"\]/)
  assert.match(mobile, /-webkit-backdrop-filter: none/)
  assert.match(mobile, /animation: none/)
  assert.match(mobile, /min-height: 44px/)
  assert.match(mobile, /visibility: hidden/)
  assert.match(mobile, /\[data-planora-ios-header\] \[data-planora-notification-bell\]:focus-visible/)
})


test("desktop Companies KPI cards match Financeiro styling without changing iPhone", () => {
  const companies = read("src/components/superadmin/companies-page.tsx")
  const billing = read("src/components/superadmin/billing-page.tsx")
  assert.match(billing, /className="gap-1 rounded-xl border-border\/80 bg-white py-4 shadow-none"/)
  assert.match(billing, /className="flex items-start justify-between gap-2 px-4"/)
  assert.match(billing, /className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-\[#edf7ef\] text-\[#207e4d\]"/)
  assert.match(billing, /className="mt-2 text-\[24px\] font-semibold tracking-tight tabular-nums"/)

  const metric = companies.slice(
    companies.indexOf('data-planora-company-stat={metric.key}'),
    companies.indexOf('</article>', companies.indexOf('data-planora-company-stat={metric.key}')),
  )
  for (const token of [
    "md:justify-between", "md:gap-2", "md:rounded-xl",
    "md:border-border/80", "md:px-4", "md:py-4", "md:shadow-none",
    "md:order-2", "md:size-8", "md:rounded-lg",
    "md:bg-[#edf7ef]", "md:text-[#207e4d]", "md:size-4",
    "md:order-1", "md:space-y-2",
    "md:text-[11px]", "md:text-muted-foreground",
    "md:mt-2", "md:text-[24px]", "md:font-semibold", "md:tracking-tight",
  ]) assert.ok(metric.includes(token), token)

  // Existing mobile CSS classes are kept verbatim and desktop overrides use md:.
  for (const token of [
    "gap-2.5 rounded-[18px]", "bg-white p-3",
    "sm:gap-3 sm:rounded-[19px] sm:p-4",
    "flex size-9", "rounded-xl sm:size-11",
    "size-[18px] sm:size-5",
    "mt-1 text-[23px] font-bold", "sm:text-[29px]",
  ]) assert.ok(metric.includes(token), token)
})
