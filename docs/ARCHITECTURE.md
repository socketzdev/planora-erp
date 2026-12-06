# Arquitetura atual do Planora

> **Sincronizado com a `main` em 05/12/2026, HEAD `f87e16e8` (05/12/2026).**
> A versão anterior deste arquivo era um snapshot v6 (branch `feat/team-and-workspace-foundation-v6-20261117`) com a nota de que a `main` estava na v4 — isso **não é mais verdade**. A integração da homologação (branch `fix/homologacao-integracao-20261206`, ainda sem merge na `main`) inclui migrações até v26 (pizzas v24, segurança v25, balcão/SSE v26), Food operacional v18–v26, billing manual, notificações (v16) e equipe de plataforma. O snapshot v6 foi movido para o apêndice **[histórico]** no fim deste arquivo.
> Arquitetura **single-server**, sem serviços externos mandatórios em runtime da API.

## Visão geral

~~~text
Browser  http://localhost:5173  (dev)
   │
   ├── React 19 + TypeScript / Vite 8
   │     ├─ App.tsx: bootstrap de sessão e acesso
   │     ├─ lib/auth-client.ts + lib/api/*: fetch same-origin, sem token em JS
   │     ├─ SuperadminDashboard: estado/rotas/history
   │     ├─ Superadmin: Dashboard | CompaniesPage | BillingPage | SecurityPage | IntegrationsPage
   │     └─ Food: FoodWorkspace (owner / waiter / courier / cashier)
   │
   └── /api/*  [Vite dev proxy; Caddy reverse_proxy em prod]
         │ Origin exata em POST/PATCH; cookie opaco HttpOnly
         ▼
      Node.js HTTP ESM (server/app.mjs + server/routes/*)
         ├─ autenticação e MFA: store/password/mfa (+ whatsapp.mjs, OTP v7–v9)
         ├─ autorização de Superadmin: checagem no SQLite
         ├─ empresas e analytics: admin.mjs
         ├─ exportação CSV: integrations.mjs (GET só Superadmin)
         ├─ isolamento lógico: tenancy.mjs (contexto/membership/escopo)
         ├─ gestão de equipe e convites: team.mjs (RBAC v5 + courier)
         ├─ preparação idempotente: provisioning.mjs (workspace técnico v6)
         ├─ billing manual: subscriptions / billing-plans / billing-authorization (v13–v15)
         ├─ notificações: notifications.mjs (v16)
         ├─ equipe global: platform-team / platform-invitations (v11–v12)
         ├─ Food: routes/food.mjs + food-core / food-operations / food-check-service /
         │          food-cashier (v19) / food-stock-service + food-inventory (v20) /
         │          food-print (v21) / food-delivery-service / food-reports / food-expenses (v23)
         ├─ /api/tenants/*: associação explícita e settings por empresa
         ├─ /api/admin/companies/:id/isolation: metadados administrativos
         ├─ /api/admin/companies/:id/food-panel: leitura Food auditada, sem impersonação
         └─ SQLite DatabaseSync / WAL: db.mjs + db-schema.mjs (v1–v15) + *-schema.mjs (v18–v26)
                ├─ users / sessions / login_limits / recovery_codes
                ├─ companies / company_settings / company_memberships
                ├─ company_invitations (hash e estado de convite v5)
                ├─ tenant_audit (eventos isolados por company_id)
                ├─ company_provisioning / food_workspaces (v6)
                ├─ food_categories / food_tables (v6: estrutura vazia)
                ├─ food_checks / food_orders / food_order_items / food_products (v18)
                ├─ food_cash_shifts / food_payments / food_cash_movements (v19)
                ├─ food_stock_items / food_product_ingredients / food_stock_movements /
                │  food_order_consumptions (v20)
                ├─ food_check_shares / food_delivery_zones (v22)
                ├─ food_expenses (v23)
                ├─ billing_subscriptions / billing_events / billing_invoices /
                │  billing_actions / billing_recovery_notices (v13–v15)
                ├─ platform_notifications / platform_admin_invitations (v11–v12, v16)
                ├─ whatsapp_challenges / whatsapp_limits / whatsapp_outbox (v7–v9)
                └─ auth_audit / admin_audit / schema_migrations
~~~

Não existe ORM, microserviço, Redis, fila, Postgres, GraphQL ou gateway. **Existem** convites por link manual, gestão de colaboradores v5, páginas por tenant, billing manual sem cobrança real, notificações persistidas e Food operacional v18–v26 (integração, sem merge na `main`) — sem verificação externa de e-mail, sem NFC-e e sem homologação de produção. **Há isolamento lógico de acesso por empresa** com vínculos explícitos, FKs compostas nos dados Food e autenticação no servidor. Consulte [TENANCY.md](TENANCY.md).

## Frontend

- `src/main.tsx` monta `App`. `src/App.tsx` solicita `GET /api/auth/me` antes de apresentar conteúdo e distingue login, usuário comum e Superadmin.
- `src/lib/auth-client.ts` e `src/lib/api/*` definem todos os tipos/contratos consumidos pela UI, emitem `fetch` com `credentials: 'same-origin'` e `cache: 'no-store'`. Mutação é JSON e usa POST/PATCH.
- `src/components/superadmin/dashboard.tsx` faz bootstrap de `adminClient.overview()`, gerencia `revision` para refresh, abre modal e sincroniza localização via `history.pushState`/`popstate`; não usa React Router.
- Subpáginas Superadmin: `CompaniesPage`, `BillingPage` (Financeiro), `SecurityPage`, `IntegrationsPage`, `ReportsPage`, `PlatformTeamPage`. Componentes visuais vêm de `src/components/ui/`.
- Food: `FoodWorkspace` unifica topbar e navegação por cargo; `owner-panel.tsx` (Sidebar shadcn), `waiter-panel.tsx` (mobile até 767px, bottom sheets), `courier-panel.tsx`, `cashier-panel.tsx`. Ver `docs/FOOD_ARCHITECTURE_2026-11-21.md` e `docs/FOOD_SHADCN_UI_2026-11-22.md`.
- `src/components/app-shared.tsx` é a fonte do menu; itens sem backend ficam `disabled`. A Sidebar controla responsividade, pesquisa no menu e preferência de ilustração dispensada por usuário.
- Renderização usa dados reais; nome de usuário da saudação é derivado da parte local do e-mail, não de um campo `name` persistido.
- UI de configuração MFA usa QR local vendorizado (`src/lib/qrcode.js`), sob licença em `src/lib/QR-CODE-LICENSE.txt`.

## Backend

- `server/index.mjs`: carrega .env, valida configuração, abre DB, limpa expirados e sobe o HTTP server. Encerramento via SIGINT/SIGTERM fecha servidor e banco.
- `server/app.mjs` + `server/routes/*`: `createApiServer({config,db})`, roteamento manual HTTP, leitura de JSON (limite 8 KiB), checagem de Origin, cookies, chamadas de auth, MFA, admin e respostas/erros.
- `server/store.mjs`: sessões, usuários públicos, limites persistidos, auditoria de auth e contagem de falhas.
- `server/password.mjs`: scrypt; no máximo duas verificações pesadas simultâneas por processo.
- `server/mfa.mjs`: Base32/TOTP, AES-GCM do segredo e HMAC dos códigos de recuperação.
- `server/admin.mjs`: consulta agregada do dashboard, listagem SQL, criação idempotente e transição de status com auditoria.
- `server/tenancy.mjs`: contexto tenant por user/company, listagem restrita, settings protegidas por owner/manager e resumo administrativo.
- `server/team.mjs`: convites por token hash, cadastro/aceitação, cargo por empresa (inclui courier), revogação e auditoria. Serviço reutilizado por Admin e owner/manager.
- `server/db.mjs` / `server/db-schema.mjs` / `server/db-transaction.mjs`: schema, índices, migrações aditivas v1–v26 e `BEGIN IMMEDIATE`/`COMMIT` com rollback.
- `server/backup.mjs` e `backup-cli.mjs`: snapshot SQLite, criptografia e restauração para novo arquivo.
- `server/food-*.mjs`: serviços Food com revalidação de sessão, vínculo, cargo, licença e workspace **dentro** de `BEGIN IMMEDIATE`; chave UUID idempotente e fingerprint por operação; preços capturados (snapshot) pelo servidor no aceite; impressão criada na mesma transação do pedido.
- `server/subscriptions.mjs` / `server/billing-*.mjs`: entitlement temporal, catálogo versionado, trial 14 dias, cortesia 30 dias — **sem gateway, webhook ou cobrança real**.
- `server/whatsapp.mjs`: fila SQLite persistente e cifrada de OTP, backoff, anti-enumeração; **desabilitado sem credenciais Meta**.

## Ciclo de requisição

1. Browser acessa `/api/*` pela própria origem.
2. No desenvolvimento, Vite encaminha `/api` para `127.0.0.1:8787`. Em produção, exemplo Caddy serve `dist/` e encaminha `/api` ao loopback.
3. Para mutações, servidor valida `Origin === APP_ORIGIN` (sem CORS amplo), Content-Type JSON e corpo limitado.
4. Servidor resolve sessão pelo cookie; mutações do Superadmin exigem usuário atual com `role='superadmin'` no DB.
5. Mutações Food e de billing revalidam vínculo/cargo/licença/MFA **dentro** da transação, não só antes de ler o corpo.
6. SQL usa parâmetros preparados; operações com múltiplas escritas usam transação.
7. Resposta JSON `{...}` e erros estruturados `{code,message}`, sem stack trace para cliente.

## Dados de dashboard

`GET /api/admin/overview` agrega `companies` por SQL, gerando contagens e tendências mensais (12 meses) e semanais (7 semanas) em UTC. Empresas recentes são limitadas a cinco; atividade administrativa a oito eventos. Campo `platforms` permanece por compatibilidade, **não** para exibir produto específico no Superadmin.

## Food: o que existe e o que não existe

Existe na `main` (fundação operacional, **sem homologação de produção**): mesas e comandas, categorias/produtos em centavos, pedidos por mesa e delivery, transferência e divisão de conta, caixa manual com turnos e pagamentos parciais informados pelo operador, estoque com fichas técnicas e baixa transacional, relatórios 7/30 dias, delivery com bairros, entregador courier, garçom offline com IndexedDB, impressão **não fiscal** com fila transacional e confirmação humana. Ver [FOOD_ARCHITECTURE_2026-11-21.md](FOOD_ARCHITECTURE_2026-11-21.md), [FOOD_PHASE2_2026-11-21.md](FOOD_PHASE2_2026-11-21.md) e [FOOD_PHASE3_2026-11-21.md](FOOD_PHASE3_2026-11-21.md).

Não existe: NFC-e/NF-e, gateway de pagamento, Pix/TEF automático, app mobile nativo, impressora ESC/POS física homologada, sincronização automática offline. O tempo real (SSE) existe em processo único com hub em memória (sem pub/sub entre instâncias) e o KDS existe como tela de tickets abertos. A confirmação humana de impressão **não** é prova física de que o papel saiu. Detalhes e limites em [FOOD_ARCHITECTURE_2026-11-21.md](FOOD_ARCHITECTURE_2026-11-21.md).

## Arquitetura ainda ausente

Isolamento lógico v4/v5/v6, cargos, convites, billing manual e Food v18–v26 existem na integração. Ainda faltam: homologação de produção (domínio HTTPS, backup offsite, restore drill, monitoramento), segregação de credenciais de identidade vs. runtime (issue #66), recuperação institucional de MFA (issue #67), testes de concorrência/carga real, auditoria WCAG e validação visual em aparelhos reais. Não apresentar a fundação como ERP operacional pronto. Veja [TENANCY.md](TENANCY.md) e `docs/PRODUCTION_READINESS_2026-11-17.md` (snapshot de 17/11 — os gates lá listados continuam abertos).

## Não quebrar a arquitetura sem ADR

Qualquer migração para Postgres, API framework, React Router, autenticação por telefone, cloud, mobile, billing real ou agente exige um registro em [DECISIONS.md](DECISIONS.md), plano de migração e testes. A preferência por código modular é mandatória, mas evitar refatoração gratuita.

## Limite v6 **[histórico — já incorporado]**

Novas empresas têm bootstrap técnico automático na transação de cadastro. Empresas legadas são preparadas por endpoint administrativo idempotente. A preparação cria apenas a raiz isolada e esquemas vazios de categorias/mesas, não entrega CRUD operacional. O usuário de restaurante só consulta o estado se tiver membership válido; o Superadmin não entra em dados privados por bypass. Consulte [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Apêndice — snapshot v6 **[histórico, 21/11/2026]**

Texto anterior deste arquivo (mantido para contexto, **não** é o estado atual): a seção abaixo descrevia a arquitetura v6 na branch `feat/team-and-workspace-foundation-v6-20261117`, com a `main` na v4, sem dados operacionais Food e sem APIs de operação Food. Isso foi superado pelos merges #185–#198 em 22/11/2026, que trouxeram o Food v18–v23 para a `main`. Não usar este apêndice como contrato atual.

- Single-server, sem serviços externos mandatórios; isolamento lógico v4, cargos v5, bootstrap v6 vazio.
- Tabelas então existentes: users/sessions/login_limits/recovery_codes, companies/company_settings/company_memberships, company_invitations, tenant_audit, company_provisioning/food_workspaces, food_categories/food_tables (vazias), auth_audit/admin_audit/schema_migrations.
