# Handoff atual do Planora para qualquer IA

**Data:** 2026-11-17. **Repositório privado:** `socketzdev/planora-erp`. **Nome do produto:** Planora, nunca “Planora 2.0”. **Branch de trabalho v5/v6:** `feat/team-and-workspace-foundation-v6-20261117`. A `main` foi confirmada em `fdb5987b3eefe5cf86cca733a6e60fdf4041dcd9` no início desta tarefa, com PR #126 de isolamento v4 integrado. **V5/v6 ainda não integradas** neste snapshot. **PR #127 em draft:** https://github.com/socketzdev/planora-erp/pull/127. Não afirmar merge sem verificar. Revalidar no GitHub antes de usar qualquer número/estado deste documento.

## Fechamento parcial do Superadmin (17/11/2026)

Foi adicionada a camada de gestão de cadastros e trilha de auditoria: `server/admin.mjs` permite `PATCH` restrito para `name,phone,status` e exporta `listCompanyActivity`; `server/app.mjs` serve `GET /api/admin/companies/:id/activity` somente para Superadmin; `src/lib/auth-client.ts` implementa cliente e tipos; novos componentes `edit-company-dialog.tsx` e `company-activity-history.tsx`, ligados à página Empresas e modal Estrutura. Testes: `tests/company-management.test.mjs` e `tests/e2e/superadmin.spec.ts` (caso novo de edição + histórico).

**Evidência de validação:** cópia fiel de 156 arquivos da branch em Vercel Sandbox Node 24.22.1 / Amazon Linux 2023, `npm ci`, `npm test` **58/58**, `npm run build` e `npm audit --omit=dev --audit-level=high` (0 vulnerabilidades), todos PASS. Chromium instalou, bibliotecas instaladas via `dnf`, mas o browser não conseguiu digitar nos campos e todos os 8 testes Playwright falharam no login; **não interpretar como homologação E2E**. GitHub Actions da PR está sem runner (run 44024312153, steps vazios). `main` NÃO recebeu os commits de Superadmin v5-v7. A PR #127 continua draft até comprovação.

Leia **[SUPERADMIN_COMPLETION.md](SUPERADMIN_COMPLETION.md)** para estado exato, limitações, requisitos de homologação e próxima execução.

## Resumo executivo

A reconstrução atual **não é o antigo ERP completo**: é uma base limpa Node/SQLite + React/Vite/shadcn com login, Superadmin, empresas, indicadores reais, MFA, backups e equipes por tenant. A nova **v6 cria um workspace técnico isolado e vazio na mesma transação do cadastro** e permite retry para cadastros antigos, mas NÃO entrega operação Food.

**Módulos inexistentes:** PDV, comandas/pedidos, catálogo com CRUD, edição de mesas, cozinha, impressora térmica, pagamentos, financeiro real, billing, autenticação WhatsApp, API externa, app Expo e Agent Gemini. Esquemas vazios de `food_categories` e `food_tables` **não equivalem a módulos**.

## Regras de arquitetura e UI aprovadas

- Frontend: React 19, TS, Vite 8, Tailwind 4, shadcn/ui radix-nova, Efferd Dashboard 3 e Recharts. Fundo branco puro, verde como acento e gradientes internos suaves, organização visual Apple-inspired; **não** pintar o fundo verde nem exibir “Planora Food” no Superadmin.
- Backend: Node 24 recomendado, HTTP/ESM, `node:sqlite` DatabaseSync, SQLite WAL com `BEGIN IMMEDIATE`; nenhum ORM, gateway, JWT, e-mail ou WhatsApp automático.
- Backend é a única autoridade para role e `company_id`. A role Superadmin não bypassa as APIs privadas `/api/tenants/*`.
- Sessões em cookie HttpOnly SameSite=Strict, senhas scrypt, TOTP opcional, Origin exata para mutações, auditoria e idempotência de cadastro.
- Não criar métricas monetárias fictícias nem menus clicáveis para operações ausentes.
- Não fazer merge de mudança funcional com E2E/CI desconhecidos sem avaliação explícita de risco.

## Linha do tempo verificável

- PR #122: base Superadmin endurecida.
- PR #123: documentação canônica e `AGENTS.md`.
- PR #124: CircleCI Free configurado, **mas serviço não foi comprovadamente conectado ou executado**.
- PR #125: Integrações gratuitas manuais WhatsApp click-to-chat e exportação CSV; sem API externa.
- PR #126 **integrado na main**: migração v4 e isolamento lógico com `company_memberships` e `tenant_audit`.
- **v5, branch `feat/tenant-team-roles-invites-v5-20261117` (não integrada):** migração v5 `tenant_role` e convites de token de 256 bits (somente SHA-256 no DB), owner/manager/waiter/cashier/viewer, convites 48h de uso único, novo registro por senha ou login existente, equipe no Superadmin e workspace por membro, revogação e auditoria. Segurança corrigida: revalidar Superadmin ativo no banco em toda mutação de equipe e teste contra ator stale.
- **v6, branch `feat/team-and-workspace-foundation-v6-20261117` (não integrada):** incorpora v5 e migração v6, cadastro automático atômico de workspace, retry para cadastros legados, estado real consultável por membros autorizados e UI shadcn branca. Consulte [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Fluxos implementados nas branches v5/v6

1. Superadmin autenticado cria empresa via `POST /api/admin/companies` com idempotencyKey; a transação agora insere empresa/configurações + workspace técnico e atualiza `setup_status='ready'`.
2. No diretório Empresas → Estrutura, vê dados reais/contagem, membros/convites e o estado `workspace`. Empresas legadas têm botão **Preparar ambiente**, rota `POST /api/admin/companies/:id/provision`.
3. Superadmin convida proprietário por link com fragmento `#invite=TOKEN`. O primeiro proprietário **não** aparece automaticamente. Link enviado manualmente, e-mail de conta nova **não é verificado independentemente**: não usar sem revisão de identidade em produção.
4. Proprietário aceita convite, faz login e acessa “Suas empresas”, gerencia cargos e convida equipe conforme matriz RBAC. Garçom/caixa não gerenciam membros.
5. `GET /api/tenants/:id/workspace` mostra ao membro ativo que a fundação técnica foi preparada, com contagens verdadeiras (inicialmente zero). Não libera atendimento, impressão ou caixa.

**Sentidos indispensáveis:** `company.status='active'` é cadastro habilitado; `company.setup_status='ready'` significa bootstrap técnico de estrutura, **não** restaurante operando; `platform='food'` é campo técnico legado, sem branding no Superadmin. `company_provisioning.status` representa a tentativa/consistência do workspace, sem filas externas.

## Onde alterar

| Necessidade | Arquivos |
|---|---|
| Rotas/API | `server/app.mjs`, `docs/API.md` |
| SQLite + migrations | `server/db.mjs`, `docs/DATABASE.md` |
| Criar empresa/admin | `server/admin.mjs` |
| Provisionamento v6 | `server/provisioning.mjs`, `docs/WORKSPACE_PROVISIONING.md` |
| Autorizações tenant | `server/tenancy.mjs`, `docs/TENANCY.md` |
| Equipes v5 | `server/team.mjs`, `docs/TEAM.md` |
| Cliente HTTP tipado | `src/lib/auth-client.ts` |
| Login/convite | `src/App.tsx`, `src/components/tenant/accept-invite.tsx` |
| Funcionários | `src/components/tenant/team-management.tsx`, `tenant-workspace.tsx` |
| Estrutura no Superadmin | `src/components/superadmin/company-isolation-dialog.tsx` |
| Testes v5/v6 | `tests/team.test.mjs`, `tests/provisioning.test.mjs`, `tests/e2e/team.spec.ts` |
| Testes existentes | `tests/*.test.mjs`, `tests/e2e/*.spec.ts` |

## Evidência executada na branch v6, 2026-11-17

Testes em Vercel Sandbox Node 24 com fontes de texto do repositório privado:

| Comando | Resultado |
|---|---|
| `node --test` dez famílias de auth/admin/tenancy/team/provisioning/integrations | **46/46 PASS** |
| `npm ci --no-audit --no-fund` | PASS |
| `npm run build` (TypeScript + Vite) | PASS, 2.092 módulos |
| `npm test` | **55/56 PASS**, único teste interrompido por ausência na cópia de `public/illustrations/sidebar-highlight.webp` binário; não foi possível transferir esse arquivo pelo conector GitHub |
| `npm run test:e2e` | **NÃO executado**; sandbox encerrou durante a preparação do Chromium |
| `npm audit --omit=dev --audit-level=high` | **NÃO executado** no HEAD v6 |
| CI remoto em HEAD final | **Não verificado**; problema histórico de runner GitHub continua sem confirmação de solução |

Os testes e build acima valem para o snapshot do sandbox **antes das duas últimas correções de limpeza de estado UI**, que ainda precisam de revalidação no HEAD final. Não dizer “todos os testes passaram”, “UI homologada”, “PR integrada” ou “seguro para produção”. Nenhuma migração v6 ocorreu em banco real de cliente.

## Próximos passos mandatórios

1. Confirmar SHA/branch e revisar a PR v5/v6; executar `npm ci`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high` e `npm run test:e2e` **no HEAD final** com **todos os arquivos binários originais**.
2. Playwright em Chromium: criar empresa → Estrutura pronta e vazia → convite owner → cadastro → equipe → consulta workspace; falha de rede, 390/768/1440px, Escape/teclado, estados desativados, proteção de permissões, retry de empresa legada.
3. Backup verificado/restauração em cópia de DB persistente v4/v5 → v6; concorrência entre processos de escrita e observabilidade.
4. Corrigir CI remoto sem runner, evitar bypass de gates e só então considerar merge à `main`.
5. Após isso, iniciar **Planora Food operacional**: contrato de categorias/produtos, mesas, comandas, PDV e impressão com isolamento `company_id` e permissões de owner/manager/waiter/cashier em cada endpoint. Nenhum recurso é criado por mera aparência de UI.

**Leitura obrigatória:** [../AGENTS.md](../AGENTS.md), [README.md](README.md), [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md), [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md), [TESTING.md](TESTING.md) e [SECURITY.md](SECURITY.md).
