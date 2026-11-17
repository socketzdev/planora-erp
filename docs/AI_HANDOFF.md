# Handoff para a próxima IA

**Projeto:** Planora, repositório privado `socketzdev/planora-erp`, branch principal `main`. **Nunca chamar o produto de "Planora 2.0".**

**Fotografia da base:** 2026-11-16, commit `fd9dff4bb1492d9bac392a3601bfc78f8cfecc45` (PR #122 integrado). A documentação canônica foi preparada na **PR #123**, separada da PR #122 que alterou o código. Consulte o estado da PR no GitHub antes de afirmar que foi integrada. Verifique o HEAD antes de afirmar que ainda corresponde a este estado.

## Fundação de isolamento de tenants (v4)

**PR #126** (verificar merge): branch `feat/tenant-isolation-v4-20261116` (validação isolada Node24: **43/43 Node, 6/6 Chromium, build/typecheck/audit aprovados**): migration SQLite v4 com `company_memberships` e `tenant_audit`, serviço `server/tenancy.mjs`, `/api/tenants` e settings por empresa, acesso membro/owner explicitamente registrado, Superadmin sem bypass nas APIs tenant, API administrativa de metadados `/api/admin/companies/:id/isolation`, modal shadcn **Estrutura** nas Empresas. Documentação integral em [TENANCY.md](TENANCY.md). **Ainda NÃO existem** gerência de colaboradores, convites, provisionamento ou Food operacional; nenhum usuário recebe membership automaticamente. Conferir PR, merge, status dos testes e SHA antes de declarar a feature publicada.

## CI alternativo adicionado após PR #123

**Integração preparada na PR #124:** a branch `ci/circleci-free-20261116` adiciona `.circleci/config.yml` e [CIRCLECI.md](CIRCLECI.md) para rodar Node, build, auditoria e Playwright no CircleCI Free sem depender do GitHub-hosted runner. **Conta CircleCI ainda não foi autorizada/conectada nesta sessão; nenhuma execução CircleCI foi observada.** O antigo workflow do GitHub Actions permanece para preservar regras/required checks até a alternativa passar. Confira PR, SHA e situação do CircleCI antes de declarar que a migração foi concluída.

## Feature de integrações gratuitas (verificar PR e merge)

**PR #125:** branch `feat/integrations-whatsapp-csv-20261116`, integrações locais e sem credenciais externas: ação WhatsApp click-to-chat em empresas com número completo e exportação CSV (endpoint Superadmin, auditado e filtrável) em nova tela `/superadmin/integrations`. Veja [INTEGRATIONS.md](INTEGRATIONS.md), testes `tests/integrations.test.mjs` e `tests/e2e/integrations.spec.ts`. **NÃO há API WhatsApp, OAuth Google/Microsoft, sincronização ou cobrança.** Conferir a PR, o merge e o estado real dos testes antes de afirmar entrega na `main`.

## Leia isto em 60 segundos

Planora é um **SaaS ERP em reconstrução**. A implementação **atual** é uma base de autenticação real e **Superadmin de cadastros de empresas**, não o ERP operacional. Frontend: Vite 8 + React 19 + TS + Tailwind 4 + shadcn/ui radix-nova/Efferd 3 + Recharts. Backend: Node.js ESM com `node:http`, `node:crypto`, `node:sqlite` (DatabaseSync) e SQLite/WAL. Não há ORM, JWT, serviço de e-mail, gateway, API WhatsApp nem módulos Food operacionais.

### O que está pronto em código

- Login com e-mail/senha, sessão via cookie HttpOnly no mesmo domínio, papéis `user`/`superadmin`, recuperação administrativa por CLI.
- MFA TOTP opcional: ativar via QR local, validar, códigos de recuperação, rotacionar/desativar, alterar senha.
- Superadmin: `/superadmin`, `/superadmin/companies`, `/superadmin/security` com histórico do navegador; dashboard com números do SQLite, quatro painéis e atividades auditadas.
- Empresas: cadastro idempotente, telefone opcional, busca/filtro/paginação, mudança de status e defaults em `company_settings`.
- Backups SQLite online criptografados AES-256-GCM, verificação e restauração em **novo arquivo**, não sobre banco vivo.
- Responsive sidebar shadcn, ilustração com X, menu com ações reais; áreas futuras desabilitadas.

### Atenção: armadilhas semânticas

- `companies.status='active'` = **cadastro habilitado**. NÃO é "restaurante funcionando".
- `companies.setup_status='not_configured'` permanece assim: NÃO há provisionamento Food. O valor `ready` existe no CHECK para um futuro fluxo, sem endpoint de provisionamento.
- `companies.platform='food'` e `overview.platforms` são campos técnicos legados/compatibilidade; não mostrar "Planora Food" no Superadmin.
- "Financeiro" na aparência visual NÃO significa que existam receitas, transações, cobranças ou gateway. Não criar KPIs monetários inventados.
- Autenticador **opcional**; o código atual usa **e-mail/senha**, não telefone/WhatsApp.
- Banco usa timestamps Unix **em milissegundos**, embora SQL converta para segundos em `strftime`. Tendências administrativas são UTC; saudação da UI usa `America/Sao_Paulo`.
- A imagem lateral e os SVGs são locais; QR é renderizado no navegador sem serviço externo.

## Última validação conhecida

Em 2026-11-16, na branch do PR #122: ambiente efêmero Ubuntu/Node **24.22.3**, `npm ci` instalou 521 pacotes; `npm run build` aprovado (2.086 módulos); `npm test` **33/33**; `npm audit --omit=dev --audit-level=high` **zero alertas**; `npm run test:e2e` **4/4** no Chromium. Esses resultados não são uma certificação de produção. A cobertura E2E MFA inclui o início com QR, **não** o ciclo completo de ativação/desativação com recuperação no browser.

**Bloqueio externo conhecido:** GitHub Actions da `main`, incluindo a execução posterior ao merge #122, reporta `failure` em ambos os jobs **antes de receber runner** (`runner_id=0`, nome vazio, `steps=[]`, ~3 segundos). Não inferir falha de teste a partir desse status. Investigar disponibilidade/permissões de runners, uso/cota e billing da conta. Não forjar status verde nem remover gates. Veja [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Trabalhos pendentes de maior prioridade

1. Resolver alocação de runners do GitHub Actions e obter pipeline verde no SHA da `main`.
2. Validar atualização/restauração com cópia de banco persistente real em ambiente de ensaio, sem arriscar dados.
3. Aumentar testes E2E de MFA (fluxo completo), estados de rede, responsividade e acessibilidade; revisar possíveis falhas de UI reais.
4. Antes de produção: TLS/CSP/cookie no domínio final, backup offsite com restore drill, observabilidade/alertas, testes concorrentes/adversariais e revisão independente de segurança.
5. Projetar isolamento multitenant e provisionamento transacional antes de implementar operação Food.
6. Futuro: Food/mesas, comandas, PDV, impressão térmica, perfis de colaboradores, relatórios e agente IA tipo painel lateral. Isto NÃO está implementado.

## Ritual obrigatório de continuação

1. Ler `AGENTS.md`, [docs/README.md](README.md) e este arquivo; inspecionar `git status`, branch e HEAD.
2. Localizar a função real via [FILE_MAP.md](FILE_MAP.md); ler o código e testes próximos.
3. Declarar o que é observado, o que é hipótese e o que será alterado. Nunca afirmar commit/merge/CI sem checar GitHub.
4. Implementar mudanças isoladas; migrar dados de modo seguro; adicionar testes verificáveis.
5. Executar `npm ci`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high`, `npm run test:e2e` quando disponíveis.
6. Registrar SHA, resultados e limitações; atualizar documentos afetados e este handoff antes de terminar.

## Não se perder: onde procurar

| Preciso de… | Ler/editar |
|---|---|
| Rotas HTTP | `server/app.mjs`, `docs/API.md` |
| Banco/migrações | `server/db.mjs`, `docs/DATABASE.md` |
| Regras empresas/métricas | `server/admin.mjs` |
| Sessões e limites | `server/store.mjs`, `server/password.mjs`, `server/mfa.mjs` |
| Login e estado inicial | `src/App.tsx`, `src/components/login-form.tsx` |
| Cliente HTTP tipado | `src/lib/auth-client.ts` |
| Layout da aplicação | `src/components/superadmin/dashboard.tsx`, `src/components/app-*.tsx` |
| Página empresas | `src/components/superadmin/companies-page.tsx` |
| MFA visual | `src/components/superadmin/security-page.tsx` |
| KPIs e gráficos | `src/components/dashboard.tsx`, `src/components/*chart.tsx`, `src/components/stats.tsx` |
| Testes e deploy | `tests/`, `playwright.config.ts`, `.github/workflows/auth-check.yml`, `deploy/` |
