# Mapa de arquivos e responsabilidade

> **Sincronizado com a `main` em 05/12/2026, HEAD `f87e16e8` (05/12/2026).**
> **Arquivo encontrado no HEAD é a verdade.** A versão anterior deste mapa era de 16/11/2026 e não cobria o Food v18–v23, as rotas em `server/routes/`, o billing manual, as notificações nem a equipe de plataforma. As seções marcadas **[histórico]** descrevem o estado anterior e foram mantidas só como contexto; o restante descreve o HEAD atual.
> Branch desta leva: `fix/homologacao-lgpd-docs-20261205` — ver `docs/TRIAGEM_ISSUES_2026-12-05.md`.

## Raiz e configuração

| Arquivo | Responsabilidade |
|---|---|
| `AGENTS.md` | Contrato de trabalho de assistentes e colaboradores |
| `README.md` | Setup resumido e links de entrada |
| `package.json` | Scripts, engines (Node `>=22.16 <25`, recomendado 24), dependências |
| `package-lock.json` | Resolução reproduzível para `npm ci` |
| `components.json` | Preset shadcn `radix-nova`, aliases e registry Efferd |
| `vite.config.ts` | React/Tailwind/alias `@` e proxy dev `/api` |
| `tsconfig*.json` | Checagem TS por projeto, sem emissão |
| `playwright.config.ts` / `playwright.compat.config.ts` | Navegador, serviços temporários, portas e banco E2E; compat cross-browser |
| `.github/workflows/ci.yml` | CI oficial (GitHub Actions, job `planora-quality`); CircleCI descontinuado pelo proprietário em 05/12/2026 |
| `.github/dependabot.yml` | Atualizações automatizadas de dependências |
| `.github/pull_request_template.md` | Template de PR (objetivo, escopo, implementado vs. planejado) |
| `.github/copilot-instructions.md` | Instruções do Muse (aponta para `AGENTS.md`) |
| `.cursor/rules/planora.mdc` | Regras do Cursor (aponta para `AGENTS.md`) |
| `.clinerules/01-planora.md` | Regras do Cline (aponta para `AGENTS.md`) |
| `.env.example` | Modelo de variáveis de ambiente (sem segredos) |
| `.gitignore` | Exclui data/, backups/, .env, WAL/SHM e segredos |
| `index.html` | Entrada HTML do Vite/React |
| `eslint.config.js` | ESLint 10 + react-hooks |

## Backend — núcleo

| Arquivo | Responsabilidade |
|---|---|
| `server/index.mjs` | Entry point de API |
| `server/config.mjs` | Ambiente e validações; proxy confiável obrigatório em produção |
| `server/app.mjs` | HTTP router, métodos, JSON (limite 8 KiB), Auth, MFA, Superadmin |
| `server/http.mjs` / `server/http-session.mjs` | Utilidades HTTP e sessão |
| `server/store.mjs` | Sessões, rate limit, auditoria de autenticação |
| `server/password.mjs` | Hash/verificação scrypt e controle de concorrência (máx. 2 simultâneas) |
| `server/mfa.mjs` | TOTP, Base32, AES-GCM, recovery code |
| `server/db.mjs` | Abertura do SQLite, WAL, `BEGIN IMMEDIATE`/transações |
| `server/db-schema.mjs` | Schema base, índices, migrações v1–v15 |
| `server/db-transaction.mjs` | Transação síncrona (sem `await` dentro do callback) |
| `server/admin.mjs` | KPIs, buscas, criação/status de empresas, auditoria |
| `server/tenancy.mjs` | Fronteira tenant servidor, contexto e role, settings e relatório de isolamento |
| `server/team.mjs` | Permissões por empresa, convites com hash, aceitação e revogação, auditoria |
| `server/provisioning.mjs` | Estado, transação de bootstrap idempotente e leitura segura de workspace (v6) |
| `server/integrations.mjs` | Exportação CSV de empresas com filtros, prevenção de fórmulas e streaming |
| `server/cli.mjs` | Setup local, usuários, papéis, senha e recuperação MFA |
| `server/backup.mjs` | Backup, verify e restore AES-GCM |
| `server/backup-cli.mjs` | Comandos/gestão de chave de backup |
| `server/privacy.mjs` | LGPD: exportação do titular, bloqueios de exclusão, anonimização de conta e de cliente Food (sem migração nova) |
| `server/notifications.mjs` | Notificações persistidas por Superadmin (v16) |
| `server/whatsapp.mjs` | Login/vínculo por OTP WhatsApp (v7–v9); desabilitado sem credenciais Meta |

## Backend — rotas (`server/routes/`)

| Arquivo | Responsabilidade |
|---|---|
| `server/routes/auth.mjs` | Login, sessão, MFA, WhatsApp |
| `server/routes/privacy.mjs` | LGPD: `GET /api/auth/privacy/export`, `POST /api/auth/privacy/delete-account`, `POST /api/tenants/:companyId/food/privacy/anonymize-customer` |
| `server/routes/companies.mjs` | CRUD administrativo de empresas |
| `server/routes/tenants.mjs` | Associação explícita e settings por empresa (`/api/tenants/*`) |
| `server/routes/tenant-invitations.mjs` | Convites por empresa |
| `server/routes/food.mjs` | API Food (`/api/tenants/:companyId/food`) — mesas, comandas, pedidos, caixa, estoque, delivery, impressão |
| `server/routes/billing.mjs` | Resumo e mutações de billing manual (`/api/admin/billing`) |
| `server/routes/notifications.mjs` | Caixa de entrada do Superadmin |
| `server/routes/platform-team.mjs` | Equipe administrativa global (owner/admin/viewer) |

## Backend — billing / planos / plataforma

| Arquivo | Responsabilidade |
|---|---|
| `server/subscriptions.mjs` | Assinaturas, entitlement temporal (`accessForCompany`), trial, cortesia, cancelamento |
| `server/billing-plans.mjs` / `server/plan-catalog.mjs` | Catálogo Core/Pro/Prime versionado e imutável (v15) |
| `server/billing-authorization.mjs` | Autorização de billing (owner + MFA em produção, revalidada na transação) |
| `server/billing-recovery.mjs` | Avisos de recuperação duráveis e idempotentes (v14; fila local, **não envia** e-mail/WhatsApp) |
| `server/platform-team.mjs` | Gestão de administradores globais (v11) |
| `server/platform-invitations.mjs` | Convites administrativos globais, 48h, uso único (v12) |
| `server/admin-food-panel.mjs` | Painel Food somente-leitura para Superadmin, auditado, sem impersonação |

## Backend — Food (v18–v24)

| Arquivo | Responsabilidade |
|---|---|
| `server/food-schema.mjs` | Tabelas Food v18: `food_checks`, `food_orders`, `food_order_items`, `food_products`, `food_print_jobs`, `food_print_settings`, `food_events`, `food_operation_keys`; cópias v18 de memberships/invitations com cargo courier |
| `server/food-core.mjs` | Núcleo Food: validação de licença/workspace, RBAC por cargo, idempotência |
| `server/food-operations.mjs` | Operações de mesas/comandas/pedidos (inclui PDV de balcão v24) |
| `server/food-check-service.mjs` | Comandas, transferência, divisão de conta |
| `server/food-cashier.mjs` + `server/food-cashier-schema.mjs` | Caixa manual v19: turnos (`food_cash_shifts`), pagamentos (`food_payments`), movimentos (`food_cash_movements`); alvo `counter` v24 |
| `server/food-inventory.mjs` + `server/food-inventory-schema.mjs` | Estoque v20: `food_stock_items`, `food_product_ingredients`, `food_stock_movements`, `food_order_consumptions` |
| `server/food-stock-service.mjs` | Baixa/devolução de estoque na transação do pedido |
| `server/food-print.mjs` | Fila transacional de impressão não fiscal, claim/start/confirm/fail/retry/review/acknowledge |
| `server/food-delivery-service.mjs` | Delivery, bairros/taxas, falha/devolução |
| `server/food-reports.mjs` | Relatórios operacionais 7/30 dias (sem lucro/receita bancária) |
| `server/food-expenses.mjs` + `server/food-expense-schema.mjs` | Despesas Food v23 (`food_expenses`) |
| `server/food-service-schema.mjs` | Divisão de conta v22: `food_check_shares`, `food_delivery_zones`, `food_print_jobs_v22` |
| `server/food-read.mjs` | Leituras/snapshot Food por cargo; KDS v24 (`readFoodKds`) |
| `server/food-realtime.mjs` | SSE v24: `GET /food/events`, replay por rowid, limites 20/tenant e 200/processo, wake hub |
| `server/food-counter-schema.mjs` | Migração v24: canal `counter` em `food_orders` e alvo `counter` em `food_payments` (rebuild das duas tabelas) |

Migrações no HEAD: v1–v15 em `server/db-schema.mjs`; v16 notificações; v17+ perfil/billing; v18 Food base; v19 caixa; v20 estoque; v21 impressão; v22 divisão/delivery; v23 despesas; v24 SSE/KDS/balcão. Tabelas operacionais Food **não** estão em `db-schema.mjs` — ver os `*-schema.mjs` acima.

## Frontend, shell e autenticação

| Arquivo | Responsabilidade |
|---|---|
| `src/main.tsx` | Boot React |
| `src/App.tsx` | Session bootstrap, gate Superadmin e telas de erro |
| `src/lib/auth-client.ts` | Tipos, errors e cliente HTTP para APIs |
| `src/lib/api/` | Clientes por domínio: `auth.ts`, `billing.ts`, `companies.ts`, `food.ts`, `notifications.ts`, `platform-team.ts`, `tenants.ts`, `request.ts` |
| `src/components/login-form.tsx` | Login e desafio MFA |
| `src/components/whatsapp-login.tsx` | Login por WhatsApp (OTP; desabilitado sem Meta) |
| `src/components/superadmin/dashboard.tsx` | Estado de overview, rotas URL, refresh, diálogo |
| `src/components/superadmin/dashboard-shell.tsx` | Composição da shell |
| `src/components/app-error-boundary.tsx` | Error boundary da aplicação |
| `src/components/app-shell.tsx` | SidebarProvider e layout principal |
| `src/components/app-header.tsx` | Header, botão global `Atualizar dados` e título da seção |
| `src/components/app-shared.tsx` | Grupos do menu, itens ativos/desabilitados |
| `src/components/app-sidebar.tsx` | Sidebar, busca no menu, ilustração dispensável |
| `src/components/nav-group.tsx` | Renderização do menu/submenus |
| `src/components/nav-user.tsx` | Menu de sessão/perfil |
| `src/components/notification-center.tsx` | Caixa de entrada do Superadmin |
| `src/components/mobile-tab-bar.tsx` | Navegação inferior mobile (Food) |

## Frontend, páginas Superadmin (`src/components/superadmin/`)

| Arquivo | Responsabilidade |
|---|---|
| `companies-page.tsx` | Busca, filtros, paginação, status, WhatsApp, CSV e modal Estrutura |
| `company-details-page.tsx` / `company-directory.tsx` | Detalhes e diretório de empresas |
| `company-isolation-dialog.tsx` | Modal shadcn com dados reais de tenant, vínculos, estados loading/erro/empty e seção Equipe |
| `create-company-dialog.tsx` / `edit-company-dialog.tsx` | Criação idempotente e edição via modal |
| `company-action-dialog.tsx` / `company-actions-menu.tsx` / `company-activity-history.tsx` | Ações e histórico auditado por empresa |
| `company-creation-progress.tsx` | Progresso da criação com plano/trial |
| `company-profile-media.tsx` | Perfil visual/branding da empresa |
| `admin-food-panel.tsx` | Painel Food somente-leitura por empresa (Superadmin) |
| `billing-page.tsx` | Financeiro: planos, assinaturas manuais, recuperação |
| `plan-manager.tsx` | Gestão do catálogo de planos |
| `security-page.tsx` | MFA, QR, recuperação e senha |
| `whatsapp-security.tsx` | Vínculo/login WhatsApp na área de Segurança |
| `platform-team-page.tsx` / `platform-invitations-panel.tsx` | Equipe e convites administrativos globais |
| `accept-platform-invitation.tsx` | Aceite de convite administrativo |
| `integrations-page.tsx` | Hub real de integrações gratuitas e marcações honestas do que ainda é planejado |
| `reports-page.tsx` | Relatórios do Superadmin |

## Frontend, Food (`src/components/food/` — 23 arquivos)

| Arquivo | Responsabilidade |
|---|---|
| `food-workspace.tsx` | Shell Food, topbar, navegação owner/garçom/entregador/caixa |
| `owner-panel.tsx` / `owner-navigation.tsx` | Painel e navegação do proprietário/gerente (Sidebar shadcn); aba Cozinha v24, selo Ao vivo/Reconectando v24 |
| `owner-orders.tsx` / `owner-insights.tsx` / `owner-reports.tsx` | Pedidos, KPIs reais e relatórios 7/30 dias; sheet Balcão v24 |
| `kds-panel.tsx` | Cozinha (KDS) v24: tickets abertos, estações, tempos, avanço de status |
| `owner-setup.tsx` | Cadastro de categorias, produtos, mesas |
| `owner-inventory.tsx` / `stock-control.tsx` | Estoque, fichas técnicas, contagem |
| `owner-print.tsx` | Fila de impressão, conferência, reimpressão supervisionada |
| `table-order-composer.tsx` | Compositor de pedidos por mesa (busca, categorias, 30 produtos/99 un., obs. 160 caracteres) |
| `waiter-panel.tsx` | Garçom mobile: mesas, comandas, pedidos, offline |
| `offline-order-editor.tsx` | Editor offline (IndexedDB, fila ordenada, chaves idempotentes) |
| `courier-panel.tsx` / `courier-order-creator.tsx` | Entregador: só entregas atribuídas |
| `cashier-panel.tsx` / `cashier-panels.tsx` | Caixa manual: turnos, pagamentos, conferência |
| `check-history.tsx` / `check-split.tsx` | Histórico paginado e divisão de conta |
| `delivery-zones.tsx` | Bairros, taxa e ETA |
| `food-artwork.tsx` | Ilustrações locais do Food |
| `table-clock.ts` | Cronômetro da comanda a partir de `opened_at` |

## Frontend, demais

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
| `src/components/tenant/team-management.tsx` | Gestão compartilhada de equipe com cargos/convites/revogação e controles shadcn |
| `src/components/tenant/tenant-workspace.tsx` | Espaço não-Superadmin com empresas autorizadas, equipe e segurança da conta |
| `src/components/tenant/accept-invite.tsx` | Fluxo de convite por link, login ou cadastro seguro de usuário |
| `src/lib/integration-links.ts` | Normaliza telefones e gera links wa.me seguros e voluntários |
| `src/lib/utils.ts` | Utilitário `cn` (clsx + tailwind-merge) |
| `public/food-sw.js` | Service Worker do garçom offline (só shell, nunca `/api`) |
| `src/lib/food/` | Utilidades do frontend Food: `offline.ts`, `use-food-events.ts` (SSE, schema v26) |
| `src/lib/company-branding-image.ts` | Imagem de branding da empresa |
| `src/components/ui/*` | Primitivas shadcn/Radix: Card, Dialog, Sidebar, etc. |
| `src/hooks/use-mobile.ts` | Breakpoint responsivo da sidebar |
| `src/index.css` / `src/styles/` | Tailwind, tokens semânticos, tema claro, `food-mobile.css` (mobile até 767px) |
| `src/lib/qrcode.js`, `src/lib/qrcode.d.ts` | QR local e tipagem; licença MIT em `src/lib/QR-CODE-LICENSE.txt` |
| `public/illustrations/*` | Imagens locais e atribuição Flowbite |

## Testes e operação

| Arquivo | Responsabilidade |
|---|---|
| `tests/api.test.mjs` | Sessões, senha, MFA, login e limites |
| `tests/admin.test.mjs` | Autorização, empresas e paginação |
| `tests/admin-hardening.test.mjs` | Replay, migração legada, auditoria, proxy |
| `tests/security-remediation.test.mjs` | Rate limit sensível e migrations |
| `tests/mfa.test.mjs` | Vetores TOTP, criptografia, senha |
| `tests/backup.test.mjs` / `tests/offsite-backup.test.mjs` | Backup verificado/restaurado; offsite |
| `tests/qr.test.mjs` | Encoder QR vendorizado |
| `tests/integrations.test.mjs` | CSV admin, autorização e revogação, filtros, fórmula e auditoria |
| `tests/tenancy.test.mjs` | V4 SQLite persistente, autorização tenant, cross-tenant, revogação, escrita e auditoria |
| `tests/team.test.mjs` | V5 migration, RBAC, invites, expiração, CSRF, cross-tenant, último owner, cadastro de conta |
| `tests/provisioning.test.mjs` | Criação automática, replay, origem, isolamento, falha e migração v5→v6 |
| `tests/billing*.test.mjs` | Planos, assinaturas, recuperação, HTTP, migração legada |
| `tests/whatsapp.test.mjs` | Vínculo/login OTP, limites, anti-enumeração |
| `tests/notifications.test.mjs` | Caixa de entrada do Superadmin |
| `tests/platform-*.test.mjs` | Equipe e convites administrativos globais |
| `tests/food-*.test.mjs` | Food HTTP, caixa, estoque, operações, UI estática, tabelas, impressão |
| `tests/security-*.test.mjs` | Races de autorização, revogação de sessão, SQLite/WAL, convites |
| `tests/persistence-hardening.test.mjs` / `tests/stress/` / `tests/production/` | Persistência multiprocesso, stress determinístico, produção simulada |
| `tests/privacy.test.mjs` | LGPD: exportação, exclusão por anonimização, bloqueios de dono único, anonimização de cliente, Origin |
| `tests/docs-file-map.test.mjs` | `npm run docs:check`: FILE_MAP vs. árvore real (referências e cobertura) |
| `tests/company-*.test.mjs` | Gestão de empresas, branding, wizard, criação, detalhes e painel administrativo |
| `tests/admin-food-panel.test.mjs` | Painel Food somente-leitura do Superadmin |
| `tests/auth-races.test.mjs` | Condições de corrida em autenticação |
| `tests/email-boundaries.test.mjs` | Validação e limites de e-mail |
| `tests/http-runtime.test.mjs` | Runtime HTTP (limites, timeouts, headers) |
| `tests/invitation-retention.test.mjs` | Retenção/poda de convites expirados |
| `tests/invite-production-guard.test.mjs` | Guardas de convite em produção |
| `tests/ios-mobile-visual.test.mjs` | Visual mobile iOS (estático) |
| `tests/owner-onboarding.test.mjs` | Onboarding do primeiro proprietário |
| `tests/sqlite-file-permissions.test.mjs` | Permissões 0600 do SQLite/WAL |
| `tests/persistence-worker.mjs` | Worker auxiliar de testes de persistência multiprocesso (não é teste) |
| `tests/companies-ui.test.mjs`, `tests/sidebar-*.test.mjs`, `superadmin-ui.test.mjs`, `illustrations.test.mjs` | Testes **estáticos/de fonte**, não E2E visual |
| `tests/e2e/*.spec.ts` (21 specs) | Playwright: superadmin, team, food-operations, whatsapp-login, security-center, billing/financeiro, notifications, ios-mobile, a11y-smoke, browser-compat, entre outros |
| `tests/e2e/server.mjs` | API e usuário fictício em banco temporário, só testes |
| `scripts/benchmark-admin.mjs` | Benchmarks com 1k/10k/100k empresas em memória |
| `scripts/production-smoke.mjs` | Smoke HTTPS somente-leitura |
| `scripts/check-file-map.mjs` | `npm run docs:check`: FILE_MAP vs. árvore real |
| `scripts/backup-offsite.mjs` | Envio offsite de backup por rclone com verificação de bytes |
| `deploy/Caddyfile.example` | Exemplo HTTPS, proxy, CSP e headers |
| `deploy/planora-api.service`, `deploy/planora-backup.service`, `deploy/planora-backup.timer`, `deploy/planora-offsite-backup.service`, `deploy/planora-offsite-backup.timer` | Exemplos systemd; **não instalados** |
| `deploy/planora.env.production.example` | Modelo de .env de produção (sem segredos) |

## Regra de dono de docs

- **Toda PR que criar, renomear, mover ou remover** um arquivo em `server/`,
  `src/`, `tests/`, `scripts/`, `deploy/`, `docs/`, `public/` ou na raiz **deve
  atualizar este mapa na mesma PR**. Quem toca o código é dono de manter o mapa.
- **Checagem automática:** `npm run docs:check` (`scripts/check-file-map.mjs`)
  falha se alguma referência do mapa não existir ou se algum arquivo da árvore
  não estiver mapeado. Rode antes de abrir a PR; o teste
  `tests/docs-file-map.test.mjs` cobre o verificador.
- **Contam como mapeados:** referências diretas, globs (`tests/food-*.test.mjs`),
  diretórios (`src/components/ui/*`), documentos datados/snapshots em `docs/`
  (ex.: `*_2026-11-20.md`, `HOMOLOGATION_*`, `QA_*`) e arquivos linkados em
  `docs/README.md`.
- **Exceção:** vite.preview.config.ts e vite.tunnel.config.ts são configs
  locais não commitadas e são ignoradas explicitamente pelo verificador — não
  entram no mapa.
- Em conflito, vale o arquivo no HEAD, não o mapa: corrija o mapa, nunca o
  contrário.

## Dívidas de nomeação

Alguns componentes importados da referência Efferd mantiveram nomes do domínio de atendimento (`RecentConversations`, `SupportActivity`, `CsatResponsesChart`, `FirstReplyTimeChart`), mas exibem **dados de empresas**. Não assumir que existem tickets, CSAT ou chamadas de suporte. Renomear só com refactor completo de imports/testes, em PR separada.

## Arquivos adicionados na fundação v6 **[histórico — já na `main`]**

| Arquivo | Responsabilidade |
|---|---|
| `server/provisioning.mjs` | Estado, transação de bootstrap idempotente e leitura segura de workspace |
| `tests/provisioning.test.mjs` | Criação automática, replay, origem, isolamento, falha e migração v5→v6 |
| `docs/WORKSPACE_PROVISIONING.md` | Contrato/limites do bootstrap isolado |
| `src/components/superadmin/company-isolation-dialog.tsx` | Indicador real e botão de recuperação para empresas antigas |
| `src/components/tenant/tenant-workspace.tsx` | Consulta real do workspace por membro autorizado |

## Docs (76 arquivos em `docs/`)

Índice canônico: `docs/README.md`. Documentos de estado atual: `AGENTS.md`, `docs/AI_HANDOFF.md`, `docs/CHANGELOG.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/LGPD.md`, `docs/DECISOES_FISCAL_PAGAMENTO.md`. Documentos de homologação/auditoria datados (`HOMOLOGATION_*`, `SECURITY_AUDIT_*`, `CODE_AUDIT_2026-11-20.md`, `QA_*`) são **snapshots históricos** — ler para contexto, não usar como contrato atual. Em conflito, vale: código no HEAD > testes > documentação canônica recente > notas históricas.
