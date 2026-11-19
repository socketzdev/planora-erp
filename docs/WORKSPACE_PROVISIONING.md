# Provisionamento de ambientes por empresa · SQLite v6

> Escopo implementado na branch `feat/team-and-workspace-foundation-v6-20261117`. **Workspace preparado NÃO significa ERP Food operacional.** Ainda não existem endpoints de criação de mesas, comandas, produtos, pedidos, PDV, pagamentos ou impressão.

## O que acontece em Criar empresa

A ação `POST /api/admin/companies` mantém o mesmo contrato e idempotência por `idempotencyKey`, mas agora executa, em **uma única transação `BEGIN IMMEDIATE`**, a gravação de `companies`, `company_settings`, `company_provisioning`, `food_workspaces` e os eventos de auditoria.

- A criação nova termina com `setup_status='ready'` **somente quando as estruturas mínimas foram criadas**. Em caso de falha SQL, a transação inteira é revertida.
- `ready` identifica exclusivamente a **fundação técnica isolada**. Não significa restaurante capaz de receber pedidos.
- Nenhum proprietário, funcionário ou acesso é vinculado automaticamente; o responsável deve aceitar convite. O Superadmin **não recebe acesso a dados privados** por ser Superadmin.
- Categorias e mesas são inicialmente **vazias**. Não inserir dados falsos para sugerir operação pronta.
- Retries da criação com mesma chave/mesmo autor e fingerprint repetem a empresa original, sem recriar workspace ou auditoria.

## Recuperação de empresas legadas

`POST /api/admin/companies/:companyId/provision` recebe exatamente `{}` e exige:
- sessão Superadmin válida com papel ainda ativo no SQLite;
- `Origin` exata e JSON;
- ID UUID de empresa ativa; empresa ausente → 404, inativa → 409.

Resposta `201 {workspace,replayed:false}` ao preparar/recuperar, ou `200 {workspace,replayed:true}` quando já está corretamente pronta. A operação é idempotente; `BEGIN IMMEDIATE` serializa concorrência entre processos SQLite. Não cria uma segunda linha de workspace nem reaplica dados fictícios.

Falhas internas revertem a tentativa inteira, retornam erro HTTP sanitizado e tentam registrar estado `failed` / `PROVISION_FAILED` em transação separada. O registro de falha é de melhor esforço, não garantia em disco indisponível/corrompido. Um novo POST pode recuperar a empresa.

## Modelo de dados v6

- `company_provisioning(company_id PK/FK,status,attempts,updated_at,ready_at,error_code)`: estado `pending|provisioning|ready|failed`, tentativas e diagnóstico sanitizado. Como a preparação é síncrona e transacional, `provisioning` é normalmente interno à transação.
- `food_workspaces(company_id PK/FK,schema_version,created_at,provisioned_by)`: raiz técnica por empresa.
- `food_categories(company_id,id,name,sort_order,created_at)`: esquema vazio, PK composta `(company_id,id)`.
- `food_tables(company_id,id,number,label,created_at)`: esquema vazio, PK composta e `UNIQUE(company_id,number)`.
- `companies.setup_status` permanece com enum legado `not_configured|ready` para compatibilidade; `ready` aqui indica apenas bootstrap técnico. O endpoint `workspace` é a fonte confiável de estado.

As tabelas novas usam FK e escopo explícito por `company_id`; essa base não concede permissões de operação, nem implementa APIs Food. Futuras entidades de pedidos/itens precisam FKs compostas entre recursos para impedir referências cruzadas.

## Endpoints de leitura e interface

- `GET /api/admin/companies/:id/isolation`: estrutura administrativa com `isolation.workspace` (status, versão, tentativas, contagens, horários e erro sanitizado). Não retorna dados internos de outro restaurante.
- `GET /api/tenants/:id/workspace`: requer login, usuário ativo e membership explícito numa empresa ativa. Não existe bypass Superadmin. Desconhecido, inativo e cruzado retornam 404, sem enumerar empresas.
- `src/components/superadmin/company-isolation-dialog.tsx`: exibe estrutura pronta, dados reais vazios e ação Preparar ambiente/Tentar novamente para cadastros legados.
- `src/components/tenant/tenant-workspace.tsx`: exibe prontidão consultada no servidor. Não habilita PDV ou mesas fictícias.

## Conflitos e validação

| Situação | Esperado |
|---|---|
| Cadastro novo | workspace pronto e vazio no mesmo commit SQL |
| Replay idêntico | não duplica linha nem evento |
| Empresa antiga | prepara uma vez, pode repetir sem mudanças |
| Empresa inativa | não permite (409) |
| Usuário de outra empresa | não lê workspace (404) |
| Superadmin sem membership | pode ver somente metadados administrativos, não usar endpoint tenant |
| Falha de INSERT simulada | rollback, estado failed quando DB permite, retry limpo |
| Upgrade SQLite v5→v6 | não cria workspace invisível em empresas antigas |

**Evidência na branch:** em Vercel Sandbox Node 24, 46/46 testes backend selecionados passaram e `npm run build` (TypeScript/Vite) passou (2.092 módulos). `npm test` teve 55/56 PASS na cópia do sandbox: o teste restante `tests/sidebar-highlight.test.mjs` não rodou com sucesso porque a imagem binária `sidebar-highlight.webp` do repositório privado **não foi transferida à cópia isolada**. Isso é uma limitação da cópia de validação, não evidência de um bug no arquivo original. **Playwright E2E e CI remoto no HEAD final não foram concluídos nessa sessão.** Não tratar esses resultados como homologação de produção.

## Antes de usar com clientes

- Fazer backup validado e restaurar num arquivo de teste antes da migração v6 em banco persistente real.
- Confirmar E2E de cadastro→Estrutura→convite→aceite→workspace em Chromium real.
- Validar acessibilidade, mobile, proteção CSRF, concorrência de processos SQLite e rollback após falha.
- Revisar autenticação/verificação de identidade do fluxo de convites e observabilidade/backup offsite.
- Construir APIs e autorização por cargo específicas para categorias, mesas, pedidos e PDV antes de habilitar qualquer recurso operacional.

Relacionado: [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md), [API.md](API.md), [TESTING.md](TESTING.md).
