# GitHub Copilot Instructions: Planora

Para qualquer sugestão, edição ou PR, leia e cumpra o [AGENTS.md](../AGENTS.md) e o índice [docs/README.md](../docs/README.md). O estado verificável da base está em [docs/AI_HANDOFF.md](../docs/AI_HANDOFF.md).

- Nome do produto é **Planora**; não "Planora 2.0".
- Implementação atual: login real + Superadmin de empresas; não existem ERP Food operacional, isolamento multi-tenant, cobrança, WhatsApp OTP ou Gemini Agent.
- Autorização no Node/SQLite, sessão por cookie HttpOnly, MFA opcional; nunca expor segredo, inventar estatística ou tornar placeholder clicável.
- Stack: Vite/React/TS/Tailwind/shadcn/Efferd 3, Node ESM e SQLite. Fundo branco e verde como acento.
- Antes de aceitar código, consultar `docs/FILE_MAP.md`, `docs/API.md`, `docs/DATABASE.md` e testes da área.
- PR deve indicar comandos/testes **realmente executados**, atualizar documentação e respeitar problema conhecido de runner CI (veja `docs/TROUBLESHOOTING.md`).
