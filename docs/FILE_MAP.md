# Mapa de arquivos e responsabilidade

> **Arquivo encontrado no HEAD é a verdade.** Este mapa foi produzido a partir da árvore real de 2026-11-16, não de nomes hipotéticos.

## Raiz e configuração

| Arquivo | Responsabilidade |
|---|---|
| `AGENTS.md` | Contrato de trabalho de assistentes e colaboradores |
| `README.md` | Setup resumido e links de entrada |
| `package.json` | Scripts, engines, dependências |
| `package-lock.json` | Resolução reproduzível para `npm ci` |
| `components.json` | Preset shadcn `radix-nova`, aliases e registry Efferd |
| `vite.config.ts` | React/Tailwind/alias `@` e proxy dev `/api` |
| `tsconfig*.json` | Checagem TS por projeto, sem emissão |
| `playwright.config.ts` | Navegador, serviços temporários, portas e banco E2E |
| `.github/workflows/auth-check.yml` | Pipeline (atualmente bloqueado por runner) |
| `.github/dependabot.yml` | Atualizações automatizadas de dependências |

## Backend

| Arquivo | Responsabilidade |
|---|---|
| `server/index.mjs` | Entry point de API |
| `server/config.mjs` | Ambiente e validações; proxy confiável obrigatório em produção |
| `server/app.mjs` | HTTP router, métodos, JSON, Auth, MFA, Superadmin |
| `server/store.mjs` | Sessões, rate limit, auditoria de autenticação |
| `server/password.mjs` | Hash/verificação scrypt e controle de concorrência |
| `server/mfa.mjs` | TOTP, Base32, AES-GCM, recovery code |
| `server/db.mjs` | SQLite, schema, índices, migrations v1-v5, transações |
| `server/admin.mjs` | KPIs, buscas, criação/status de empresas, auditoria |
| `server/tenancy.mjs` | Fronteira tenant servidor, contexto e role, settings e relatório de isolamento |
| `server/team.mjs` | Permissões por empresa, convites com hash, aceitação e revogação, auditoria |
| `server/integrations.mjs` | Exportação CSV de empresas com filtros, prevenção de fórmulas e streaming |
| `server/cli.mjs` | Setup local, usuários, papéis, senha e recuperação MFA |
| `server/backup.mjs` | Backup, verify e restore AES-GCM |
| `server/backup-cli.mjs` | Comandos/gestão de chave de backup |

## Frontend, shell e autenticação

| Arquivo | Responsabilidade |
|---|---|
| `src/main.tsx` | Boot React |
| `src/App.tsx` | Session bootstrap, gate Superadmin e telas de erro |
| `src/lib/auth-client.ts` | Tipos, errors e cliente HTTP para APIs |
| `src/components/login-form.tsx` | Login e desafio MFA |
| `src/components/superadmin/dashboard.tsx` | Estado de overview, rotas URL, refresh, diálogo |
| `src/components/superadmin/dashboard-shell.tsx` | Composição da shell |
| `src/components/app-shell.tsx` | SidebarProvider e layout principal |
| `src/components/app-sidebar.tsx` | Sidebar, busca no menu, ilustração dispensável |
| `src/components/app-header.tsx` | Header, atualizações e título da seção |
| `src/components/app-shared.tsx` | Grupos do menu, itens ativos/desabilitados |
| `src/components/nav-group.tsx` | Renderização do menu/submenus |
| `src/components/nav-user.tsx` | Menu de sessão/perfil |

## Frontend, páginas e visualizações

| Arquivo | Responsabilidade |
|---|---|
| `src/components/dashboard.tsx` | Composição da Visão geral e boas-vindas |
| `src/components/stats.tsx` | Quatro KPIs de cadastro |
| `src/components/conversation-volume-chart.tsx` | Crescimento mensal |
| `src/components/channel-breakdown-chart.tsx` | Situação de empresas |
| `src/components/csat-responses-chart.tsx` | Cadastros mensais |
| `src/components/first-reply-time-chart.tsx` | Tendência semanal |
| `src/components/recent-conversations.tsx` | **Empresas recentes**, apesar do nome herdado |
| `src/components/support-activity.tsx` | **Atividade administrativa real**, apesar do nome herdado |
| `src/components/indicator.tsx` | Elementos de indicador |
| `src/components/dashboard-skeleton.tsx` | Estado de carregamento |
| `src/components/superadmin/companies-page.tsx` | Busca, filtros, paginação, status, WhatsApp, CSV e modal Estrutura |
| `src/components/superadmin/company-isolation-dialog.tsx` | Modal shadcn com dados reais de tenant, vínculos, estados loading/erro/empty e seção Equipe |
| `src/components/tenant/team-management.tsx` | Gestão compartilhada de equipe com cargos/convites/revogação e controles shadcn |
| `src/components/tenant/tenant-workspace.tsx` | Espaço não-Superadmin com empresas autorizadas, equipe e segurança da conta |
| `src/components/tenant/accept-invite.tsx` | Fluxo de convite por link, login ou cadastro seguro de usuário |
| `src/components/superadmin/integrations-page.tsx` | Hub real de integrações gratuitas e marcações honestas do que ainda é planejado |
| `src/lib/integration-links.ts` | Normaliza telefones e gera links wa.me seguros e voluntários |
| `src/components/superadmin/create-company-dialog.tsx` | Criação idempotente via modal |
| `src/components/superadmin/security-page.tsx` | MFA, QR, recuperação e senha |
| `src/components/ui/*` | Primitivas shadcn/Radix: Card, Dialog, Sidebar, etc. |
| `src/hooks/use-mobile.ts` | Breakpoint responsivo da sidebar |
| `src/index.css` | Tailwind, tokens semânticos, tema claro e chart palette |
| `src/lib/qrcode.js`, `qrcode.d.ts` | QR local e tipagem; licença em `QR-CODE-LICENSE.txt` |
| `public/illustrations/*` | Imagens locais e atribuição Flowbite |

## Testes e operação

| Arquivo | Responsabilidade |
|---|---|
| `tests/api.test.mjs` | Sessões, senha, MFA, login e limites |
| `tests/admin.test.mjs` | Autorização, empresas e paginação |
| `tests/admin-hardening.test.mjs` | Replay, migração legada, auditoria, proxy |
| `tests/security-remediation.test.mjs` | Rate limit sensível e migrations |
| `tests/mfa.test.mjs` | Vetores TOTP, criptografia, senha |
| `tests/backup.test.mjs` | Backup verificado/restaurado |
| `tests/qr.test.mjs` | Encoder QR vendorizado |
| `tests/integrations.test.mjs` | CSV admin, autorização e revogação, filtros, fórmula e auditoria |
| `tests/tenancy.test.mjs` | V4 SQLite persistente, autorização tenant, cross-tenant, revogação, escrita e auditoria |
| `tests/team.test.mjs` | V5 migration, RBAC, invites, expiração, CSRF, cross-tenant, último owner, cadastro de conta |
| `tests/e2e/team.spec.ts` | Chromium: Superadmin convida owner, usuário cria conta, owner convida garçom, acesso restrito |
| `tests/companies-ui.test.mjs`, `sidebar-*.test.mjs`, `superadmin-ui.test.mjs`, `illustrations.test.mjs` | Testes **estáticos/de fonte**, não E2E visual |
| `tests/e2e/server.mjs` | API e usuário fictício em banco temporário, só testes |
| `tests/e2e/superadmin.spec.ts` | Playwright/Chromium: quatro fluxos de navegador; dados únicos por teste |
| `tests/e2e/integrations.spec.ts` | Playwright: hub Integrações, download de CSV e link WhatsApp real |
| `scripts/benchmark-admin.mjs` | Benchmarks com 1k/10k/100k empresas em memória |
| `deploy/Caddyfile.example` | Exemplo HTTPS, proxy, CSP e headers |
| `deploy/planora-backup.service`, `planora-backup.timer` | Exemplos systemd; **não instalados** |

## Dívidas de nomeação

Alguns componentes importados da referência Efferd mantiveram nomes do domínio de atendimento (`RecentConversations`, `SupportActivity`, `CsatResponsesChart`, `FirstReplyTimeChart`), mas exibem **dados de empresas**. Não assumir que existem tickets, CSAT ou chamadas de suporte. Renomear só com refactor completo de imports/testes, em PR separada.

## Arquivos adicionados na fundação v6

| Arquivo | Responsabilidade |
|---|---|
| `server/provisioning.mjs` | Estado, transação de bootstrap idempotente e leitura segura de workspace |
| `tests/provisioning.test.mjs` | Criação automática, replay, origem, isolamento, falha e migração v5→v6 |
| `docs/WORKSPACE_PROVISIONING.md` | Contrato/limites do bootstrap isolado |
| `src/components/superadmin/company-isolation-dialog.tsx` | Indicador real e botão de recuperação para empresas antigas |
| `src/components/tenant/tenant-workspace.tsx` | Consulta real do workspace por membro autorizado |
