# Cline project rules | Planora

Before acting, read `AGENTS.md` and `docs/AI_HANDOFF.md`; navigation is in `docs/README.md`. Those files are authoritative. This file is only an adapter.

- Product: Planora, never Planora 2.0.
- Current code: authentication + Superadmin, NOT operational Food/multitenant.
- Stack: React/TS/Vite/shadcn/Efferd frontend, Node ESM + SQLite backend; white-first Apple-inspired look, restrained green.
- No fake finance, tenant isolation, WhatsApp OTP, billing, printing or Gemini tools presented as implemented.
- Server checks all roles; preserve MFA, HttpOnly sessions, request Origin, idempotency, migrations and audit trails.
- Review code and nearby tests first; update docs/contracts/handoff after changes, state real commands/CI status and never fabricate success.
