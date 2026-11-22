# Planora Food: workspaces, roles and visual standards

Date: 2026-11-22

## Three primary experiences and tenant security

1. Owner / manager: full restaurant operations, business KPIs, delivery/table orders, catalog, tables, team within their permissions, cash, stock, printing, reports, audit logs and expense entry. Server authorizes each tenant, session, license and role.
2. Waiter: mobile-first table service plus useful full-width desktop, local order drafts and offline synchronization. Can open checks and submit table orders. Cannot read financial reports, expenses, tenant team or submit delivery orders.
3. Courier: mobile and desktop routes, completion and failure events. Can create delivery orders through a restricted catalog. Cannot manipulate order prices, assign staff, dispatch orders, read other couriers' deliveries, access finance, stock or team administration. New courier-originated delivery orders require manager assignment.

The existing cashier role is a specialized transactional permission beyond these three primary experiences. No Superadmin bypass or impersonation.

## UX and visual rules

- Genuine shadcn/ui with semantic tokens, white and neutral surfaces, restrained green accents and non-duplicated headings.
- System iOS font stack on Food pages, safe areas, subtle translucent mobile tab bars, grouped surfaces, sheet overlays, clear labels, accessible touch targets and reduced-motion/transparency.
- Calm desktop owner sidebar with establishment name prominent; mobile navigation includes a More sheet for secondary sections.
- Waiter has inline desktop navigation and bottom mobile navigation; courier uses an iPhone-style bottom bar plus desktop actions.

## Analytics and expenses

- Report API returns tenant-scoped aggregates from stored orders, payment attestations and order line items, not synthetic values.
- Owner dashboard features best-selling products by quantity, distribution of recorded cash/Pix/card receipts and true manually registered expenses.
- Expense ledger migration v23 stores amount in centavos, category, description, server timestamp and audit actor. Only owner/manager may record or read.
- Payment totals are manual operator records, not bank verified.
- Partial operational balance (receipts minus explicitly registered expenses) is not profit, COGS, taxes, or verified bank cash flow. Missing expense records are excluded; never invent costs.

## QA

- Test every role boundary and tenant separation, session, license and idempotency.
- Test Node, lint, TypeScript and Vite build before merge.
- Browser QA on authenticated owner, waiter, courier and cashier at 320, 375, 390, 430, 768, 1024, 1260, 1440 px. No claims of screenshots without captures.
- References: https://ui.shadcn.com/docs/components/radix/sidebar ; https://ui.shadcn.com/docs/components/radix/chart ; https://developer.apple.com/design/human-interface-guidelines/tab-bars/
