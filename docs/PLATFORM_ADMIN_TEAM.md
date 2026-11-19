# Equipe administrativa da plataforma • Fundação v11

Estado: implementado na **PR #130**, branch `feat/platform-admin-team-shadcn-20261119`, empilhada sobre a **PR #129**. **Não está na main**, nem homologado remotamente pelo CircleCI.

## Escopo

A equipe administrativa do **Planora (plataforma)** é distinta de `company_memberships` e dos cargos de **funcionários de cada empresa**. O Superadmin gerencia cadastros e autorizações da plataforma; a entrada na API privada de uma empresa requer, separadamente, membership nessa empresa. Não foi implementada nenhuma operação Food.

O novo menu **Organização → Equipe administrativa** abre `/superadmin/team`. A página usa componentes shadcn existentes (`Card`, `Table`, `Select`, `Dialog`, `Input`, `Badge`, `Button`, `Skeleton`) e preserva a linguagem visual branca com acentos verdes, acessibilidade, estados vazio/carregando/erro, busca paginada, indicadores e histórico. O botão de adicionar pessoa opera **sobre uma conta ativa já existente**: o projeto ainda **não** possui convites de plataforma nem provisionamento público de usuários administrativos.

## Cargos (somente usuários com `users.role='superadmin'`)

| `users.platform_role` | Leitura do Superadmin | Alterar empresas/equipes de empresa | Alterar equipe administrativa |
| --- | --- | --- | --- |
| `owner` | Sim | Sim | Sim, com senha atual e MFA se configurado |
| `admin` | Sim | Sim | Não |
| `viewer` | Sim | Não | Não |

A proteção é verificada no **servidor** em `requireSuperadmin`, independentemente de visibilidade de botões na UI. A conta viewer mantém acesso de consulta a relatórios, histórico e exportação CSV. Autorização de tenant nunca decorre automaticamente de um desses cargos.

## Operações e segurança

- `GET /api/admin/team?page=1&limit=20&search=` lista exclusivamente Superadmins existentes, com resumo, MFA habilitado ou não e 15 eventos recentes de auditoria (não mostra hash ou senha). Os filtros aceitam `limit=10|20|50`, `page>=1` e busca de até 80 caracteres.
- `POST /api/admin/team` corpo `{email,role,password,code?}` promove uma conta **ativa existente**, usando `role=owner|admin|viewer`; a senha/código são do **proprietário que executa a ação**, nunca do convidado. Não permite conta inexistente, duplicidade ou criação anônima.
- `PATCH /api/admin/team/:userId` `{role,password,code?}` altera cargo; `DELETE` `{password,code?}` revoga acesso à plataforma, mantendo vínculos com empresas já existentes.
- Em todas as mutações: Origin exata, JSON estrito, sessão autenticada, `users.role=superadmin` e `platform_role=owner` na leitura inicial **e dentro da transação**, confirmação de senha com rate limit, MFA se habilitado, checagem de frescor, auditoria e invalidação de **todas** as sessões do alvo.
- Proibido mudar/revogar o próprio acesso pela API, ou retirar o último proprietário de plataforma **ativo**. Operação não expõe senhas, MFA ou tokens ao audit log; apenas e-mails/cargos.
- Em `NODE_ENV=production`, Superadmin continua obrigado a configurar MFA para acessar APIs administrativas. A opção de suporte de emergência CLI `auth:grant-superadmin` define explicitamente `platform_role=owner`; `auth:revoke-superadmin` protege o último owner ativo.

## Migração e legado

A versão **11** do esquema adiciona `users.platform_role TEXT NOT NULL DEFAULT 'owner' CHECK(...)` e registra a versão em `schema_migrations`. **Somente a coluna é aditiva**, sem criar membership. O default mantém a autoridade de Superadmins antigos durante migração para evitar perda total de acesso. Um usuário regular possui a coluna, mas ela **não lhe confere acesso** sem `users.role='superadmin'`. Promoções pela API sempre definem o cargo explicitamente; revogações voltam a `role=user,platform_role=viewer`.

Teste migração primeiro em cópia de base e com backup validado. O código não aplicou alteração na base viva do usuário.

## Testes e gates

- Os testes Node `tests/platform-team.test.mjs` exercitam isolamento da equipe, listagem, Origin, senha, validação de corpo, RBAC de leitura, sessão revogada, autoalteração, auditoria, último proprietário e migração.
- A regressão de `schema_migrations` foi atualizada para incluir v11 nos testes de hardening, recovery e backup.
- **QA isolada em sandbox Node 24.22.3:** `npm test` **110/110**, produção simulada **9/9**, recovery **4/4**, stress **7/7**, Playwright E2E **46/46**, compatibilidade de navegadores **4/4**, `npm run build` e `npm run lint` PASS, `npm audit --audit-level=moderate` **0 vulnerabilidades detectadas**. Registro detalhado [QA_PLATFORM_ADMIN_TEAM_2026-11-19.md](QA_PLATFORM_ADMIN_TEAM_2026-11-19.md). Este resultado não equivale ao pipeline remoto.
- **Pendente antes de merge/produção:** CircleCI verde no SHA final; verificação de identidade e provisionamento administrativo seguro; TLS/host real, Meta WhatsApp, backups fora do host, monitoração, revisão de segurança. Não declarar o Superadmin 100% pronto comercialmente.

Referências: [TEAM.md](TEAM.md), [API.md](API.md), [SECURITY.md](SECURITY.md), [CIRCLECI.md](CIRCLECI.md).
