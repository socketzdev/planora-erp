# Superadmin: estado de fechamento da fundação (17/11/2026)

> Estado real do código, não um certificado de produção. O módulo administrativo está em **PR #127 (draft)**, ainda sem merge na `main`. Não declarar “Superadmin 100% homologado” ou “pronto para clientes” sem cumprir os gates abaixo.

## Recursos implementados

- Login com sessão HTTP-only, revogação e MFA TOTP opcional, códigos de recuperação e QR local.
- Painel Superadmin com números calculados do SQLite, crescimento, empresas recentes e auditoria resumida; sem faturamento simulado.
- Criação de empresa idempotente com nome/telefone essenciais e provisionamento transacional de workspace técnico vazio.
- Listagem server-side paginada, busca e filtro ativo/inativo, CSV restrito ao Superadmin e link de contato WhatsApp manual.
- **Edição de cadastro** de empresa: nome e telefone, inclusive remoção do telefone; PATCH restrito e transacional.
- **Histórico administrativo por empresa**: eventos do próprio `admin_audit`, com responsável, data e paginação; sem expor detalhes sensíveis.
- Ativação/desativação de empresa, trilhas de auditoria, visão estrutural do isolamento e retry de workspace legado.
- Administração de equipe com convites revogáveis de uso único, roles por empresa, bloqueio de escalada de privilégios e usuários sem bypass Superadmin para recursos privados.
- Interface atual React/Vite + shadcn, branca, com tons de verde como acento. Edição usa modal com confirmação de gravação, validação de entrada e feedback de falha.

## Novos contratos v7 de gestão administrativa

- `PATCH /api/admin/companies/:id` aceita pelo menos um campo entre `name`, `phone` e `status`, somente Superadmin, Origin exata e JSON. Não altera `company_id`, `setup_status` ou vínculos de tenant. Mudanças reais apenas geram eventos.
- `GET /api/admin/companies/:id/activity?page=1&limit=10` lista eventos admin escopados por empresa, máximo 50 por página, sem `details_json`. Nunca autoriza membro comum.
- A UI possui `EditCompanyDialog` e `CompanyActivityHistory`, abertos a partir da lista e modal Estrutura.

Veja [API.md](API.md), [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md) e [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Validação reproduzível concluída

**Branch** `feat/team-and-workspace-foundation-v6-20261117`; snapshot dos testes Node: commit `fb6f3733480f41951496288ec21ba82180cfa30a` + commits anteriores de código. Ambiente isolado Amazon Linux 2023, Node **24.22.1**, projeto Vercel Sandbox `planora-ci-validation`, 156 arquivos recuperados do repositório, incluindo `public/illustrations/sidebar-highlight.webp`.

| Gate | Resultado observado |
|---|---|
| `npm ci --no-audit --no-fund` | PASS |
| `npm test` | **58 testes passaram, 0 falharam** |
| `npm run build` | PASS: TypeScript + Vite |
| `npm audit --omit=dev --audit-level=high` | PASS: **0 vulnerabilidades reportadas** |
| `npm run test:e2e` em Chromium | **NÃO VALIDADO**: faltavam bibliotecas no primeiro ciclo; instaladas pelo `dnf`, mas o browser conseguia disparar `keydown` e não inseria texto em inputs. Os oito cenários falharam no pré-requisito de login. Isso não prova que o frontend esteja quebrado nem que funcione corretamente |
| GitHub Actions PR #127 | **FALHA DE INFRA**: run `44024312153`, jobs sem nenhum step executado (`steps: []`), ainda sem runner funcional |

O teste novo de edição/histórico foi adicionado ao Playwright após a primeira bateria Node e incluído na segunda tentativa Chromium. Nenhuma bateria E2E pode ser alegada como aprovada nesse SHA.

## Pendências obrigatórias de fechamento

1. Rodar **Playwright completo** em Linux suportado com browser funcional, especialmente edição de empresa e histórico, convites, sessão/MFA, desktop/móvel, acessibilidade e navegação por teclado.
2. Fazer QA visual real em resoluções de 390, 768, 1440 px, verificar overflow, estados vazios e erros de rede. Layout não foi aprovado por screenshots nesta execução.
3. Desbloquear CI (runner Actions ou CircleCI Free conectado pelo proprietário), obter execução remota verde para o HEAD exato; não contornar checks.
4. Migrar e restaurar uma **cópia representativa de SQLite persistente** com backup e rollback; validar concorrência cross-processo, isolamento adversarial e carga.
5. Para clientes reais, definir infraestrutura HTTPS/proxy/observabilidade, backup offsite/restore drill e revisão de segurança independente.
6. Se “completo” também incluir comercial/financeiro de SaaS: **planos, billing, cobrança e pagamentos são futuro**, não aparentar dinheiro recebido quando não existe fonte real. Não colocar telas fictícias.

**Sem invenções:** `setup_status=ready` significa workspace **técnico** preparado, não catálogo, mesas, PDV, comanda ou impressão do Food. WhatsApp é apenas click-to-chat, não autenticação por WhatsApp oficial. Não inferir receitas/lucro de empresas cadastradas.

## Próxima etapa segura

Quando todos os gates de testes acima passarem, revisar PR #127 para merge controlado. Depois implementar o catálogo Food em módulos novos com `company_id` obrigatório e permissão explícita a cada operação. Não mover `main` ou declarar produção durante a homologação.
