## Migração v7, WhatsApp (19/11/2026)

Adicionar coluna opcional UNIQUE users.whatsapp_phone; tabela whatsapp_challenges com código HMAC-SHA256 por usuário, número, finalidade, expiração de cinco minutos e contagem de falhas; tabela whatsapp_limits com limites persistentes de IP e telefone identificados por HMAC. A migração é aditiva e preserva registros existentes. Ver [WHATSAPP_AUTH.md](WHATSAPP_AUTH.md).

# Banco de dados e migrações (contrato atual)

**Implementação fonte:** `server/db.mjs`, `server/admin.mjs`, `server/tenancy.mjs` e `server/provisioning.mjs`. Banco único SQLite via `node:sqlite`/`DatabaseSync`. As migrações v4–v5 implementam **isolamento lógico na API** (associação explícita usuário/empresa, cargos por tenant, convites de uso único), sem bases físicas independentes; as migrações v18–v26 acrescentam a operação Food (mesas, comandas, pedidos, caixa, estoque, impressão, delivery, despesas, tamanhos de pizza v24, segurança v25, balcão/SSE v26) sobre a mesma base. Consulte [TENANCY.md](TENANCY.md). Arquivo padrão: `./data/planora-auth.sqlite` (definido por `AUTH_DATABASE_PATH`).

## Conexão e transações

- `PRAGMA foreign_keys=ON`, `busy_timeout=5000`, `trusted_schema=OFF`, `journal_mode=WAL` para arquivo persistente; memória em testes.
- `inTransaction(db, work)` usa `BEGIN IMMEDIATE`, `COMMIT`, `ROLLBACK` em erro; chamada síncrona. **Não** executar `await` dentro do callback.
- Chaves primárias usualmente UUIDs em texto, exceto `sessions.token_hash`, `login_limits.bucket_hash`, migrações numéricas e `company_settings.company_id`.
- Datas `created_at`, `expires_at`, `idle_until`, etc. são **Unix epoch em milissegundos**. Conversão para `strftime` divide por 1000; datas de métricas UTC.

## Entidades e colunas importantes

### `users`

| Campo | Tipo/regra | Interpretação |
|---|---|---|
| `id` | TEXT PRIMARY KEY | UUID |
| `email` | TEXT UNIQUE COLLATE NOCASE | login normalizado |
| `password_hash` | TEXT | scrypt salt/hash, nunca texto puro |
| `active` | INTEGER 0/1 | habilitação da conta |
| `role` | TEXT `user`/`superadmin` | adicionado com migração; padrão user |
| `created_at`, `password_changed_at` | INTEGER | timestamps ms |
| `mfa_secret_cipher` | TEXT nullable | segredo TOTP cifrado |
| `mfa_pending_cipher`, `mfa_pending_until` | nullable | inscrição MFA temporária |
| `mfa_last_step` | INTEGER, -1 default | impede reuso TOTP aceito |

### `sessions`

`token_hash` PK (SHA-256 do token opaco do cookie), `user_id` FK CASCADE, `created_at`, `last_seen_at`, `idle_until`, `expires_at`. Timeout de inatividade: **60 minutos**; expiração absoluta: **7 dias**; renovação de atividade gravada no máximo 1 vez por 60 s. Apenas o **hash**, nunca o token bruto, é persistido.

### `login_limits`

`bucket_hash` PK, `failures`, `window_start`, `blocked_until`. Hash/HMAC de bucket protege e-mail/IP nos limites. Janela de 15 min; armazenada para uma única instância da API.

### `recovery_codes`

PK composta `(user_id, code_hash)`, FK CASCADE. Código de recuperação é persistido por HMAC e consumido por DELETE atômico.

### `companies`

| Campo | Tipo/regra | Semântica |
|---|---|---|
| `id` | TEXT PK | UUID interno |
| `name` | TEXT | nome do cadastro |
| `slug` | TEXT UNIQUE | nome normalizado + prefixo do UUID |
| `phone` | TEXT nullable | telefone informado, **não** login |
| `platform` | CHECK `food` | compatibilidade técnica do modelo atual |
| `status` | CHECK `active/inactive` | status **administrativo do cadastro** |
| `setup_status` | CHECK `not_configured/ready` | disponibilidade operacional; criado como `not_configured` |
| `request_key` | TEXT nullable, UNIQUE INDEX | UUID de idempotência, sem duplicação em retry |
| `request_fingerprint` | TEXT nullable | SHA-256 de campos normalizados para rejeitar conflito |
| `created_at` | INTEGER | criação ms |
| `created_by` | FK users RESTRICT | operador de cadastro |

**Importante:** `setup_status='ready'` é valor permitido no schema e existe API
implementada de provisionamento (`POST /api/admin/companies/:id/provision`, ver
[API.md](API.md)). Não marcar empresa pronta artificialmente.

### `company_settings`

Uma linha por empresa: `company_id` PK/FK CASCADE, `locale='pt-BR'`, `currency='BRL'`, `timezone='America/Sao_Paulo'`, `created_at`. É somente configuração inicial; NÃO cria workspace, empregados, mesas ou estoque.

### `admin_audit`

`id`, `actor_id` FK users RESTRICT, `entity_type='company'`, `entity_id`, `event`, `details_json` (status anterior/novo sem segredos), `created_at`. A função `auditCompany` garante timestamp de inserção crescente mesmo se eventos ocorrerem no mesmo milissegundo; índice ordena timeline. `auth_audit` separa `id`, `user_id`, `event`, `created_at`; política de limpeza de auth_audit ~90 dias.

### `company_memberships` (v4 + v5)

PK composta `(company_id, user_id)`, ambas FKs. A coluna legada `permission` permanece `owner|member`; **v5 adiciona `tenant_role`** com CHECK owner/manager/waiter/cashier/viewer, default viewer; owner legado é migrado para owner. Ninguém é associado silenciosamente. Índice por usuário/empresa. Vínculos/cargos e onboarding são gerenciados via `server/team.mjs` (veja [TEAM.md](TEAM.md)).

### `company_invitations` (v5)

`token_hash` SHA-256 é PK, `company_id` FK CASCADE, `email` normalizado, `tenant_role` (owner/manager/waiter/cashier), `invited_by` FK, `created_at`, `expires_at`, `revoked_at`, `consumed_at`, `accepted_by`. Índices por empresa/data e empresa/e-mail. Tokens aleatórios em claro **nunca** são salvos. Limite de 50 convites/empresa/24h e prazo de 48h; retenção/limpeza operacional pendente.

### `tenant_audit` (v4/v5)

`id` UUID, `company_id` FK, `actor_id` FK, `event`, `details_json`, `created_at`; índice `tenant_audit_by_company`. Registra mudança real de fuso de empresa com valores anterior/novo.

### `schema_migrations`

`version` INTEGER PK, `description`, `applied_at`. Versões hoje registradas:

1. Baseline: login, sessões, MFA e companies.
2. Status/índices/auditoria de companies.
3. Idempotência, setup, company_settings e details_json.
4. Associação explícita usuário/empresa e auditoria tenant sem acesso implícito.
5. Cargo granular por empresa e convites de uso único com token hash; preserva vínculos da v4.
6. Bootstrap técnico de workspace por empresa (`company_provisioning`, `food_workspaces`, `food_categories`, `food_tables`).
7. WhatsApp verificado: `users.whatsapp_phone`, `whatsapp_challenges`, `whatsapp_limits`.
8. Outbox durável de OTP WhatsApp (cifrado).
9. Idempotência por sessão no vínculo de WhatsApp (`link_session_hash`).
10. Cadastro verificado de primeiro proprietário por WhatsApp.
11. Equipe administrativa global (owner/admin/viewer).
12. Convites administrativos globais.
13. Assinaturas comerciais, eventos e ledger de billing.
14. Avisos duráveis de recuperação de licença.
15. Catálogo de planos versionado e imutável.
16. Notificações persistidas do Superadmin.
17. Branding de empresa (`company_branding`).
18. Food base: cargos, comandas, pedidos, idempotência, impressão e auditoria (`food_events`).
19. Caixa manual: turnos, pagamentos, movimentos.
20. Estoque: itens, fichas técnicas, consumos e movimentos.
21. Autorização única para iniciar cada tentativa de impressão.
22. Divisão de conta, estações de impressão e bairros de delivery.
23. Despesas operacionais Food.

Fonte das descrições: `server/db-schema.mjs` e `server/food-*-schema.mjs`.

`openDatabase` executa `CREATE TABLE IF NOT EXISTS`, inspeciona `PRAGMA table_info`, adiciona colunas legadas e registra versões sob transação. **Esta não é uma plataforma genérica de migrações versionadas.** A v4 é aditiva e precisa ser exercitada numa cópia restaurada do banco antes da produção. Para mudanças grandes, criar mecanismo de migrations explícitas e reversíveis/planejáveis em PR própria.

## Índices atuais relevantes

`sessions_by_user`, `sessions_expiration`, `login_limits_expire`, `companies_by_created`, `companies_by_status_created`, `companies_request_key`, `admin_audit_by_entity`, `admin_audit_recent`, `audit_by_user_time`, mais índices implícitos de PK/UNIQUE.

## Operações de escrita

- Cadastro: `createCompany` valida, opcionalmente encontra `request_key`, grava empresa/settings/auditoria em transação; UI **sempre** envia UUID.
- Status: `updateCompanyStatus` valida UUID e target, só grava audit event na transição efetiva.
- MFA: revoga sessões e gira chaves/códigos sob transação.
- Login: sessões e limites persistidos, com proteção contra concorrência de scrypt por processo.

## Backup e segurança de dados

- Use `npm run backup:setup` para gerar chave **independente** em `.env`, armazene cópia segura offline.
- `npm run backup:create`: snapshot online de SQLite → AES-256-GCM → verificação criptográfica e integridade SQLite.
- `npm run backup:verify` valida arquivo; `npm run backup:restore` grava **outro** arquivo, recusa sobrescrita.
- Restore operacional exige parar API, validar cópia e trocar banco manualmente com plano de rollback. Cópias offsite e timer não ficam ativos por simplesmente estarem no repositório.
- Nunca comitar `data/`, `backups/`, `.env`, WAL/SHM ou segredos.

## Migração futura para tenancy

A fundação v4/v5 definiu associação usuário/empresa, escopo e cargos. Os
requisitos abaixo para tabelas de pedidos foram **cumpridos na v18** (Food base):
`company_id` não nulo por recurso, FKs/índices compostos para impedir relações
cruzadas, permissões Food por ação, testes adversariais e versionamento/
concorrência do banco. Veja [TENANCY.md](TENANCY.md). **Não** usar apenas a URL
ou um ID vindo do cliente como autoridade.

## Migração v6: preparação técnica por empresa

A v6 adiciona `company_provisioning` (`company_id` PK, status `pending|provisioning|ready|failed`, contador de tentativas e datas), `food_workspaces` (`company_id` PK, schema_version), `food_categories` e `food_tables` com escopo obrigatório `company_id` e chaves compostas. Não há dados fictícios/seeding em categorias e mesas. O cadastro novo grava a estrutura de forma atômica (`BEGIN IMMEDIATE`); empresas antigas permanecem pendentes até POST administrativo de provisionamento. Leia [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

`companies.setup_status='ready'` passa a indicar **somente bootstrap técnico** da empresa. A API de workspace verifica de forma independente a presença real da raiz técnica; esse estado **não habilita** por si só a operação Food — pedidos, caixa manual, pagamentos, impressão e PDV de balcão existem como módulos v18–v26 (integração da homologação, sem merge na `main`) e exigem workspace, licença ativa e cargo. Antes de aplicar v6 em DB persistente, gerar e restaurar backup em ambiente isolado.
