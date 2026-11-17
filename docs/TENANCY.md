# Fundação de isolamento multiempresa (tenant) · versão 4

> **Implementação real, não provisionamento Food.** Fonte: `server/tenancy.mjs`, `server/app.mjs`, `server/db.mjs`, `tests/tenancy.test.mjs`. O banco SQLite único oferece **isolamento lógico na API**, não bases físicas independentes nem RLS nativa no SQLite.

## Auditoria antes de alterar o projeto

Na `main` anterior, o Planora só possuía `companies` e `company_settings` com `company_id` e IDs únicos. Não havia associação de usuários a empresas, middleware/serviço de autorização por empresa, verificações de acesso horizontal ou endpoints de workspace. A role `superadmin` permitia gerenciar **cadastros** globais, o que não deve ser confundido com acessar os dados privados de cada restaurante. O módulo Food permanece ausente.

## Escolha arquitetural

- **Banco SQLite único por implantação**, para manter a stack e as migrações aditivas. Essa é uma decisão para o MVP, não promessa de escalabilidade futura ou separação física.
- Toda consulta privada deve exigir **sessão real + associação persistida** `(company_id, user_id)` no banco. Não confiar no cabeçalho `X-Tenant`, URL, cookie auxiliar, localStorage ou role do frontend como autorização.
- O contexto `tenantContext(db, user, id)` só existe se empresa **ativa**, usuário **ativo** e vínculo explícito. O contexto guarda `companyId` e nível mínimo de permissão; o código cliente não consegue forjá-lo.
- **Superadmin NÃO recebe bypass** nas rotas `/api/tenants/*`. A plataforma pode consultar **metadados administrativos** na rota separada `/api/admin/companies/:id/isolation`, mas não acessar configurações como um membro sem vínculo explícito.
- Consultas a recursos privados usam sempre `WHERE company_id = ?` com `tenant.companyId`, nunca `WHERE id=?` isoladamente para recursos que futuramente terão IDs de terceiros.
- Escritas críticas revalidam vínculo e empresa ativa na transação; auditam `company_id`, usuário e alteração, sem registrar segredos.

## Esquema: migração aditiva v4

`company_memberships`:
- PK composta `(company_id,user_id)`; colunas obrigatórias com FK `companies.id` e `users.id`.
- `permission` CHECK: `owner` ou `member`, nível mínimo para a fronteira de segurança. **Não é a matriz completa de garçom/caixa/gerente**, que será o item 2.
- `created_at` em epoch ms; índice para consultar empresas de um usuário.
- Nunca preencher automaticamente com todos os usuários, operadores ou superadmins. **Nenhum usuário recebe acesso implicitamente na migração**.

`tenant_audit`:
- `id` UUID, `company_id` FK, `actor_id` FK, `event`, `details_json`, `created_at`; índice por empresa/data.
- Hoje registra `tenant.settings_timezone_changed` com valores antigo/novo. Não é um mecanismo completo de trilha de operações Food.

`company_settings` é o **primeiro recurso real com isolamento**: já contém `company_id` como PK/FK, locale, currency, timezone. O próprio status de cadastro ativo não significa `setup_status=ready`, que continua `not_configured` até a etapa de provisionamento.

O bootstrap `openDatabase()` preserva as linhas legadas, cria tabelas/índices que faltarem e grava `schema_migrations.version=4` sob transação. Reaberturas são idempotentes. **Realizar backup verificado antes de aplicar a migração em uma base persistente existente.**

## Contratos de API (todos com cookie HttpOnly de mesma origem)

| Método / rota | Permissão | Resultado |
|---|---|---|
| `GET /api/tenants` | Usuário autenticado | Somente empresas ativas nas quais tem vínculo válido, com id, nome, setupStatus e permission |
| `GET /api/tenants/:companyId/settings` | Qualquer membro ativo da empresa ativa | `{settings:{companyId,locale,currency,timezone}}` |
| `PATCH /api/tenants/:companyId/settings` | Membro `owner` ou `manager` (v5), com Origin exata e JSON | Recebe exclusivamente `{timezone:"America/Sao_Paulo"}`; IANA timezone validada; salva apenas empresa autorizada; audita se mudou |
| `GET /api/admin/companies/:companyId/isolation` | Superadmin | Metadados administrativos: empresa, `setupStatus`, defaults e contagens de vínculos; **não** traz operações ou dados Food |

As rotas de tenant negam ID inexistente, empresa desativada ou sem vínculo com o **mesmo 404 `TENANT_NOT_FOUND`** para não facilitar enumeração. Uma conta `waiter`, `cashier` ou `viewer` recebe 403 `TENANT_READ_ONLY` ao tentar alterar configuração; não ter vínculo nunca concede leitura. Usuário sem sessão recebe 401. Escrita de origem externa recebe 403.

`company_id` no corpo do PATCH, campos inesperados, timezones inválidas e payloads além do formato são rejeitados; IDs em URL **nunca** são por si só autorização.

## Interface do Superadmin

- Na lista de Empresas, botão **Estrutura** abre `CompanyIsolationDialog` com Radix/shadcn, fundo branco, bordas leves e acentos verde-claro.
- Consulta `/api/admin/companies/:id/isolation` com autenticação real, loading, retry, erro, detalhes de configurações e **contagem verdadeira** de vínculos; não exibe usuários inventados.
- A mensagem **Ambiente operacional ainda não provisionado** permanece até existir workspace Food. Não marca tenants como prontos e não cria cargo/menu falso.
- A interface Superadmin pode exibir cadastro de todas as empresas, mas seus dados internos privados só são retornados a membros autorizados nas rotas específicas.

## Testes e invariantes para futuros módulos

`tests/tenancy.test.mjs` cobre:
- Empresas A e B com usuários distintos e níveis `owner`/`member`, sem exibição da outra empresa no catálogo.
- GET e PATCH em IDs cruzados, acesso sem sessão, ID inexistente e tentativas de bypass Superadmin.
- Escrita apenas owner, Origin, validação de campos e timezone, sem auditoria duplicada no replay.
- Revogação do vínculo, conta desabilitada e empresa inativa com bloqueio imediato.
- Inspeção administrativa e proteção contra divulgação de usuários.
- Migração simulada v3→v4 sobre SQLite persistente, linhas preservadas, FKs, CHECK, UNIQUE e reabertura sem duplicar versão.

`tests/e2e/superadmin.spec.ts` também verifica o modal Estrutura no browser com números reais, sem afirmar ambiente Food operacional.

**Padrão obrigatório para qualquer recurso Food futuro:**
1. Tabela com `company_id NOT NULL REFERENCES companies(id)`; índice por empresa e campos frequentes.
2. Se um pedido tiver produtos, categorias, mesas etc, preferir FK composta `(company_id,resource_id)` para impedir referências entre empresas **até no banco**. Não existe ainda tabela de pedidos no código atual.
3. Servidor autentica membro, confere função/papel e status na mesma operação; usa apenas `tenant.companyId` nas queries.
4. Testes de isolamento positivos e negativos com pelo menos duas empresas, dois usuários, IDs cruzados, campos maliciosos, revogação, empresa desativada e concorrência.
5. Não confiar em filtros frontend, rota, headers ou no fato de UUIDs serem difíceis de adivinhar.

## Próximas etapas, propositalmente não incluídas

- **Item 2 CONCLUÍDO na v5**: cargos, convites por link de 48h, aceite/cadastro, revogação, UI de equipe para Superadmin/owner/manager e área de funcionário. Veja [TEAM.md](TEAM.md). A migração ainda **não atribui membros silenciosamente** a empresas antigas; a vinculação é feita por convite aceito.
- **Item 3 (fundação técnica v6) CONCLUÍDO na branch**: workspace vazio idempotente, estados de preparo, retries e leitura autorizada; ainda não há operações Food. Leia [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).
- Operação Food e dados transacionais: mesas, comandas, produtos e pedidos não existem ainda; a infraestrutura desta etapa não equivale a isolamento destes módulos inexistentes.
- Produção: auditoria independente, scripts de backup/restore aplicados a DB real, observabilidade, CI remoto verde, segurança de infra, tenancy + roles auditadas em carga real.

## Evolução posterior: equipes e cargos v5

A v5 manteve a fronteira de isolamento v4 e adicionou **gestão de vínculo por cargo antes do Food**, incluindo convite por link manual, registro/login, gestão proprietário/gerente, revogação e auditoria. O registro de usuário depende da posse do link; a verificação independente de identidade/e-mail segue pendente para produção. Documentação e matriz de permissões: [TEAM.md](TEAM.md).

## Critério de aceite desta etapa

- [x] Migração v4 aditiva e tabelas com integridade relacional.
- [x] Contexto tenant derivado do servidor, explicitamente vinculado ao usuário.
- [x] Leitura e escrita de configurações por empresa com checagem SQL, auditoria e negação de ID cruzado.
- [x] API administrativa com metadados não operacionais e modal shadcn funcional.
- [x] Testes HTTP/SQLite e de navegador adicionados, com resultados efetivos documentados em [TESTING.md](TESTING.md).
- [x] Vinculação, cargos e convites por empresa (item 2, migração v5) documentados em [TEAM.md](TEAM.md).
- [x] Provisionamento **técnico** isolado e vazio (item 3, v6). [ ] Construção dos módulos Food operacionais.
