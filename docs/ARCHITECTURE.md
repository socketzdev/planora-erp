> Nota atualizada em 21/11/2026: a seção abaixo é um snapshot histórico v6. A `main` já incorporou as migrações SQLite até v17, faturamento administrativo manual, notificações e perfil visual de empresas. Para a arquitetura atual, use o código em `server/routes/`, `server/db-schema.mjs` e `src/lib/api/` como fontes prioritárias.

# Arquitetura atual do Planora

**Snapshot:** arquitetura v6 na branch de desenvolvimento `feat/team-and-workspace-foundation-v6-20261117`; `main` permanece na v4 até merge. Arquitetura **single-server**, sem serviços externos mandatórios em runtime da API.

## Visão geral

~~~text
Browser  http://localhost:5173  (dev)
   │
   ├── React 19 + TypeScript / Vite 8
   │     ├─ App.tsx: bootstrap de sessão e acesso
   │     ├─ lib/auth-client.ts: fetch same-origin, sem token em JS
   │     ├─ SuperadminDashboard: estado/rotas/history
   │     └─ Dashboard | CompaniesPage | SecurityPage | IntegrationsPage
   │
   └── /api/*  [Vite dev proxy; Caddy reverse_proxy em prod]
         │ Origin exata em POST/PATCH; cookie opaco HttpOnly
         ▼
      Node.js HTTP ESM (server/app.mjs)
         ├─ autenticação e MFA: store/password/mfa
         ├─ autorização de Superadmin: checagem no SQLite
         ├─ empresas e analytics: admin.mjs
         ├─ exportação CSV: integrations.mjs (GET só Superadmin)
         ├─ isolamento lógico: tenancy.mjs (contexto/membership/escopo)
         ├─ gestão de equipe e convites: team.mjs (RBAC v5)
         ├─ preparação idempotente: provisioning.mjs (workspace técnico v6)
         ├─ /api/tenants/*: associação explícita e settings por empresa
         ├─ /api/admin/companies/:id/isolation: metadados administrativos
         └─ SQLite DatabaseSync / WAL: db.mjs
                ├─ users / sessions / login_limits / recovery_codes
                ├─ companies / company_settings / company_memberships
                ├─ company_invitations (hash e estado de convite v5)
                ├─ tenant_audit (eventos isolados por company_id)
                ├─ company_provisioning / food_workspaces (v6)
                ├─ food_categories / food_tables (v6: estrutura vazia)
                └─ auth_audit / admin_audit / schema_migrations
~~~

Não existe ORM, microserviço, Redis, fila, Postgres, GraphQL, provisionamento Food ou gateway. **Existem** convites por link manual, gestão de colaboradores v5 e páginas por tenant, sem verificação externa de e-mail. **Há isolamento lógico de acesso a settings tenant** com vínculos explícitos e autenticação no servidor, sem dados operacionais Food. Consulte [TENANCY.md](TENANCY.md).

## Frontend

- `src/main.tsx` monta `App`. `src/App.tsx` solicita `GET /api/auth/me` antes de apresentar conteúdo e distingue login, usuário comum e Superadmin.
- `src/lib/auth-client.ts` define todos os tipos/contratos consumidos pela UI, emite `fetch` com `credentials: 'same-origin'` e `cache: 'no-store'`. Mutação é JSON e usa POST/PATCH.
- `src/components/superadmin/dashboard.tsx` faz bootstrap de `adminClient.overview()`, gerencia `revision` para refresh, abre modal e sincroniza localização via `history.pushState`/`popstate`; não usa React Router.
- Subpáginas: `CompaniesPage` (listagem paginada/alteração), `SecurityPage` (autenticador), `Dashboard` (KPIs/charts). Componentes visuais vêm de `src/components/ui/`.
- `src/components/app-shared.tsx` é a fonte do menu; itens sem backend ficam `disabled`. A Sidebar controla responsividade, pesquisa no menu e preferência de ilustração dispensada por usuário.
- Renderização usa dados reais; nome de usuário da saudação é derivado da parte local do e-mail, não de um campo `name` persistido.
- UI de configuração MFA usa QR local vendorizado (`src/lib/qrcode.js`), sob licença em `src/lib/QR-CODE-LICENSE.txt`.

## Backend

- `server/index.mjs`: carrega .env, valida configuração, abre DB, limpa expirados e sobe o HTTP server. Encerramento via SIGINT/SIGTERM fecha servidor e banco.
- `server/app.mjs`: `createApiServer({config,db})`, roteamento manual HTTP, leitura de JSON (limite 8 KiB), checagem de Origin, cookies, chamadas de auth, MFA, admin e respostas/erros.
- `server/store.mjs`: sessões, usuários públicos, limites persistidos, auditoria de auth e contagem de falhas.
- `server/password.mjs`: scrypt; no máximo duas verificações pesadas simultâneas por processo.
- `server/mfa.mjs`: Base32/TOTP, AES-GCM do segredo e HMAC dos códigos de recuperação.
- `server/admin.mjs`: consulta agregada do dashboard, listagem SQL, criação idempotente e transição de status com auditoria.
- `server/tenancy.mjs`: contexto tenant por user/company, listagem restrita, settings protegidas por owner/manager e resumo administrativo.
- `server/team.mjs`: convites por token hash, cadastro/aceitação, cargo por empresa, revogação e auditoria. Serviço reutilizado por Admin e owner/manager.
- `server/db.mjs`: schema, índices, migrações aditivas e `BEGIN IMMEDIATE`/`COMMIT` com rollback.
- `server/backup.mjs` e `backup-cli.mjs`: snapshot SQLite, criptografia e restauração para novo arquivo.

## Ciclo de requisição

1. Browser acessa `/api/*` pela própria origem.
2. No desenvolvimento, Vite encaminha `/api` para `127.0.0.1:8787`. Em produção, exemplo Caddy serve `dist/` e encaminha `/api` ao loopback.
3. Para mutações, servidor valida `Origin === APP_ORIGIN` (sem CORS amplo), Content-Type JSON e corpo limitado.
4. Servidor resolve sessão pelo cookie; mutações do Superadmin exigem usuário atual com `role='superadmin'` no DB.
5. SQL usa parâmetros preparados; operações com múltiplas escritas usam transação.
6. Resposta JSON `{...}` e erros estruturados `{code,message}`, sem stack trace para cliente.

## Dados de dashboard

`GET /api/admin/overview` agrega `companies` por SQL, gerando contagens e tendências mensais (12 meses) e semanais (7 semanas) em UTC. Empresas recentes são limitadas a cinco; atividade administrativa a oito eventos. Campo `platforms` permanece por compatibilidade, **não** para exibir produto específico no Superadmin.

## Arquitetura ainda ausente

A fundação v4 já possui contexto tenant confiável, associação membro→empresa, queries de configurações isoladas e testes de acesso cruzado. A v5 acrescentou **cargos granulares, onboarding por convite, gestão e revogação via UI**; ainda serão necessários **APIs de operação Food, FKs compostas nos futuros pedidos/itens, verificação de identidade para produção, testes de concorrência e escala**. Não apresentar a fundação como ERP operacional pronto. Veja [TENANCY.md](TENANCY.md).

## Não quebrar a arquitetura sem ADR

Qualquer migração para Postgres, API framework, React Router, autenticação por telefone, cloud, mobile, billing ou agente exige um registro em [DECISIONS.md](DECISIONS.md), plano de migração e testes. A preferência por código modular é mandatória, mas evitar refatoração gratuita.

## Limite v6

Novas empresas têm bootstrap técnico automático na transação de cadastro. Empresas legadas são preparadas por endpoint administrativo idempotente. A preparação cria apenas a raiz isolada e esquemas vazios de categorias/mesas, não entrega CRUD operacional. O usuário de restaurante só consulta o estado se tiver membership válido; o Superadmin não entra em dados privados por bypass. Consulte [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).
