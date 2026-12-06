## 23/11/2026 · Fechamento de mesa: prévia autorizada

`GET /api/tenants/:companyId/food/checks/:checkId/close-preview` exige sessão real e papel owner/manager na **mesma empresa**. É consulta somente leitura e devolve `{preview:{checkId,status,tableNumber,guestName,orderCount,pendingOrders,totalCents,paidCents,remainingCents,canClose}}`. Pedidos cancelados não entram no total; saldos vêm de pagamentos de caixa registrados, excluindo pagamentos anulados; pedido em estado diferente de `ready`/`cancelled` bloqueia fechamento. `canClose` só é verdadeiro com status aberto, nenhum pedido pendente e saldo exatamente zero.

A prévia é apenas informativa: a rota existente `PATCH /checks/:checkId/close` continua validando autorização, plano, estado e saldo sob transação (TOCTOU). O cliente pode reutilizar a **mesma** `idempotencyKey` após ACK incerto. O GET não registra pagamento, não emite fiscal e não altera o estado da mesa.

## Planora Food v24 · Produtos com tamanhos opcionais

`POST /api/tenants/:companyId/food/products` mantém o payload legado com `{name,categoryId,priceCents,idempotencyKey}` e passa a aceitar **em alternativa** `{name,categoryId,sizes:[{size,priceCents}],idempotencyKey}`. Os tamanhos permitidos são somente `P`, `M`, `G`, `GG` e `EGG`, com de um até cinco tamanhos distintos e preços inteiros de 1 a 1.000.000 centavos. Não envie `priceCents` junto de `sizes`. Repetir a mesma chave com payload idêntico devolve a resposta original; nomes/tamanhos duplicados na mesma empresa/categoria retornam `PRODUCT_SIZE_EXISTS` (409). Sem permissão de owner/manager ou licença ativa, a API recusa novos produtos. Uma operação válida cria todas as variantes **na mesma transação** e retorna `products[]` e `product` (primeira variante), sem registros parciais.

`GET /snapshot` e `GET /order-catalog` devolvem cada variante com ID e `priceCents` próprios, `size` opcional (ou null), `baseName` original e `name` legível (`Pizza Calabresa · G`). `POST /orders` **continua aceitando o mesmo formato** `{items:[{productId,quantity,note?}],...}`: o tamanho é selecionado pelo ID da variante, o servidor confirma o preço real e guarda o nome com tamanho e observação (até 160 caracteres) em `food_order_items`. Histórico, recibo não fiscal e fila de impressão consultam esse snapshot, sem alterar valores de pedidos antigos. Cada variante pode ter ficha técnica própria; não há escalonamento automático da receita.

## Planora Food v22

As rotas a seguir usam o prefixo `/api/tenants/:companyId/food`. Escritas exigem sessão, Origin, licença vigente e `idempotencyKey`. As permissões dependem do cargo na empresa.

- `GET /checks/:id?page=1` devolve histórico paginado, preços registrados e observações dos itens. `PATCH /checks/:id/table` recebe `tableId` para mover a comanda inteira a uma mesa livre. `PATCH /orders/:id/check` recebe `checkId` para transferir um pedido entre comandas abertas. Conta dividida, pagamentos e impressão iniciada protegem as operações que poderiam invalidá-los.
- `GET /checks/:id/shares` devolve as linhas disponíveis para divisão por item. `PATCH /checks/:id/shares` aceita `mode: equal | items | clear`. Nos dois modos de divisão, `people` recebe nomes em `label`; em `items`, cada pessoa envia uma lista `items` com `orderId`, `position` e `quantity`. `POST /register/payments` exige `shareId` quando a conta está dividida e respeita o saldo de cada parte.
- `POST /orders` aceita `note` por linha, com até 160 caracteres. O servidor captura setor, preço e observação na confirmação e retorna `printJobIds` com uma via para cada setor utilizado. `PATCH /products/:id/print-station` configura `station: kitchen | bar`. `GET /print-jobs?station=all&review=0&page=1` lista a fila por setor e necessidade de conferência. O perfil de papel 58/80 mm é compartilhado, e a seleção da impressora física segue pelo diálogo do sistema.
- `POST /inventory/batches` recebe `outputId`, `quantity`, `ingredients: [{id,quantity}]` e `note`. Consumo e rendimento são registrados na mesma transação. `POST /inventory/items/:id/count` recebe `expected`, `counted` e `note` e devolve a divergência; se o saldo mudar durante a contagem, exige nova conferência.
- `POST /delivery/zones` cadastra ou altera `id?`, `name`, `feeCents`, `etaMinutes` e `active`. Bairros ativos aparecem no snapshot da gerência. `POST /orders` usa `deliveryZoneId` e aceita `expectedDeliveryFeeCents` como proteção contra alteração de taxa. `PATCH /deliveries/:id/fail` exige entregador atribuído e `reason`; `PATCH /deliveries/:id/return` exige gerência e `confirmed: true`. Taxa e prazo são registrados no pedido; a confirmação de retorno preserva os lançamentos anteriores para conferência.
- Uma rejeição definitiva durante sincronização permite corrigir o pedido salvo e reenviar apenas sua nova versão, com outra chave idempotente e a ordem causal original. Respostas de confirmação desconhecida mantêm a chave anterior.

## Ajustes do Food após a revisão do PR #176

- `GET /api/tenants/:companyId/food/snapshot?ordersPage=1` prioriza pedidos em andamento e inclui `ordersPage` e `hasMoreOrders`. `GET /api/tenants/:companyId/food/deliveries?tab=active&page=1` aceita `active`, `history` ou `all` e devolve `page` e `hasMore`.
- `PATCH /api/tenants/:companyId/food/print-jobs/:id` aceita `action: "start"` com chave idempotente. O servidor concede uma única autorização por reserva. Uma repetição retorna `PRINT_ALREADY_STARTED`; a conferência manual usa as ações de revisão existentes.
- A gerência pode reatribuir uma entrega despachada quando o entregador anterior perde o cargo ou fica inativo. O evento preserva os responsáveis anterior e atual.
- `DELETE /api/admin/companies/:id` devolve HTTP 409 com `COMPANY_HAS_FOOD_CASH_RECORDS` se houver histórico de caixa Food. O cadastro e os registros ficam preservados.

## Food terceira etapa (PR #176, schema v20)

O proprietário e a gerência ganham rotas de estoque: GET /api/tenants/:id/food/inventory; POST /inventory/items (name,unit g|ml|un,minimumQuantity,idempotencyKey); POST /inventory/items/:itemId/adjust (delta inteiro,reason purchase|waste|correction,note,idempotencyKey); PATCH /inventory/products/:productId/ingredient (stockItemId,quantityPerUnit,idempotencyKey, quantidade 0 remove vínculo). Todas as escritas exigem licença, vínculo, sessão, Origin, role e transação. GET /reports/7 e /reports/30 apresenta janelas móveis de pedidos, pagamentos **manuais**, produtos mais pedidos e alertas. A disponibilidade do produto aparece no GET /snapshot?ordersPage=1 como stockTracked e stockAvailable; para offline é só uma dica, não reserva estoque. Confirmação de pedidos sempre valida o estoque dentro da transação e snapshot de consumo permite devolução exata somente ao cancelar antes do preparo; após iniciar preparo, requer conferência física, sem reposição automática. Não há CMV, lucro, nota fiscal ou conciliação bancária. Leia FOOD_PHASE3_2026-11-21.md.

## Caixa Food manual v19 (PR #176, fase 2)

Novas APIs no prefixo /api/tenants/:companyId/food: GET /register; POST /register/shifts (openingCashCents); PATCH /register/shifts/:id/close (countedCashCents,confirmed); POST /register/payments (targetType check|delivery,targetId,method cash|pix|card,amountCents,confirmed,externalReference opcional); PATCH /register/payments/:id/void (reason,confirmed); POST /register/movements (direction in|out,amountCents,reason); GET /fiscal/status (canIssue=false). Cada mutação exige idempotencyKey UUID, sessão, Origin, licença ativa, permissão tenant e transação. Somente owner/manager podem corrigir lançamentos. Caixa é manual, NÃO prova autorização bancária nem emite NFC-e. Pagamentos devem igualar o total da comanda antes de fechar a mesa. Impressão incerta: ações review (claim expirado) e acknowledge (confirmação humana do papel já impresso), evitando retries automáticos. Leia FOOD_PHASE2_2026-11-21.md.

## API Food v18 (PR em revisão, 21/11/2026)

Base `/api/tenants/:companyId/food`; sessão HttpOnly e vínculo da empresa obrigatórios, sem bypass Superadmin. Mutações exigem Origin exata, licença vigente, workspace preparado, corpo JSON, `idempotencyKey` UUID novo por operação e validação transacional de RBAC.

- `GET /snapshot?ordersPage=1`: visão com mesas e `checkId` ativo, categorias, cardápio, pedidos permitidos ao cargo, entregadores, jobs de impressão e estado de licença.
- `POST /categories`: `{name,idempotencyKey}`; `POST /products`: `{categoryId,name,priceCents,idempotencyKey}`; `POST /tables`: `{number,idempotencyKey}`, todos somente owner/manager.
- `POST /checks`: `{checkId,tableId,guestName,idempotencyKey}` (owner/manager/waiter); nome obrigatório, mesa livre.
- `POST /orders`: `{channel:'table',checkId,items:[{productId,quantity}],confirmed:true,idempotencyKey}` ou `{channel:'delivery',customerName,deliveryAddress,items,confirmed:true,idempotencyKey}` (entrega somente owner/manager). Preços recalculados pelo servidor; confirmação é durável e cria um único job de impressão.
- `PATCH /orders/:id/status`: `{status,idempotencyKey}` (owner/manager); `PATCH /orders/:id/courier`: `{courierId,idempotencyKey}`.
- `GET /deliveries?tab=active&page=1` (somente courier, somente as atribuídas); `PATCH /deliveries/:id/complete` com `{confirmed:true,idempotencyKey}` (depois de dispatched).
- `PATCH /checks/:id/close`: `{confirmed:true,idempotencyKey}` (owner/manager, apenas com pedidos prontos/cancelados). **Não** gera pagamento.
- `GET /print-jobs/:id`: comanda interna **não fiscal**; `PATCH /print-jobs/:id`: `{action:'claim'|'start'|'confirm'|'fail'|'retry'|'review'|'acknowledge',confirmed?:true,idempotencyKey}`. Não autorreimprimir jobs incertos.
- `PATCH /printer`: `{paperWidthMm:58|80,idempotencyKey}`, configura a largura. `GET /logs`: trilha de auditoria para owner/manager.

Erros típicos: 401 `UNAUTHENTICATED`, 403 `FOOD_FORBIDDEN`/`FOOD_LICENSE_REQUIRED`, 404 `TENANT_NOT_FOUND`, 409 `TABLE_OCCUPIED`/`IDEMPOTENCY_CONFLICT`/`CHECK_NOT_OPEN`/`INVALID_ORDER_TRANSITION`. Respostas não autorizam acesso fiscal. Operações offline são submetidas ao mesmo endpoint, com a mesma chave, somente após reconexão e autenticação.

## Correção de limites de equipe por licença (21/11/2026)

Para empresas com uma assinatura, `POST /api/tenants/:id/team` e `POST /api/admin/companies/:id/team` recusam um convite quando todos os assentos contratados já estão ocupados (`409 LICENSE_USER_LIMIT`). `POST /api/team/invitations/accept` revalida esse limite atomicamente antes de cadastrar o convidado; ao ultrapassar, devolve `409 LICENSE_USER_LIMIT`, preservando a conta, os vínculos e o token. O contrato da versão do plano é lido no servidor; não há confiança em limites fornecidos pela interface. Empresas sem contrato seguem o comportamento legado.

## Criação de empresa com avaliação inicial do plano (20/11/2026, branch de revisão)

- `GET /api/admin/billing/plans`: resposta `{plans:BillingPlan[]}` com catálogo existente Core/Pro/Prime e versões/arquivo. Exige Superadmin, inclusive viewer para leitura.
- `POST /api/admin/companies`: mantém campos de cadastro `{name,phone,platform:'food',idempotencyKey,ownerEmail?,ownerPhone?}` e aceita **`planCode?` opcional**. Com `planCode`, exige idempotencyKey UUID, plano ativo no catálogo, platform owner atual autenticado e MFA em produção; cria empresa, workspace vazio, convite opcional, assinatura `trialing`/fonte `trial` com 14 dias e evento billing **na mesma transação**. Resposta nova opcional `initialTrial:{planCode,endsAt,status:'trialing'}`; em replay, o token de convite não volta. Cadastro legado ou administrador sem `planCode` continua sem licença automática.
- Tipos `services,commerce,real-estate` **não são aceitos** pelo backend enquanto não forem implementados. Não há pagamento, fatura, renovação automática nem Food operacional.


**Auditoria do wizard (PR #147):** criação e edição rejeitam telefones sem 8–15 dígitos reais; o replay idempotente de criação com plano devolve o `initialTrial` ainda vigente sem nova assinatura nem convite. O cliente da criação aborta após 45s e o retry reaproveita a mesma chave de idempotência, pois a solicitação pode ter sido concluída no servidor. Guia: [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md). Testes/CI do novo HEAD ainda não confirmados.

---

## Central de notificações Superadmin (schema v16, PR em revisão)

Implementação de [NOTIFICATIONS.md](NOTIFICATIONS.md): recursos privados por administrador autenticado. A conta é obtida do cookie de sessão, nunca de parâmetros do cliente. Usuários `platform_role=viewer` têm permissão somente para ler e alterar o estado da **própria** caixa. Segurança sempre habilitada.

- `GET /api/admin/notifications?filter=all|unread|archived&category=all|companies|team|billing|security&page=1&limit=10|20|50`: objetos `{notifications,total,unread,page,pages,limit,filter,category}`; cada notificação tem `id,category,title,body,href,createdAt,readAt,archivedAt`.
- `GET /api/admin/notifications/count`: `{unread}`.
- `GET /api/admin/notifications/preferences`: `{preferences:{companies,team,billing,security:true}}`.
- `PATCH /api/admin/notifications/preferences`: `{companies:boolean,team:boolean,billing:boolean}`. Não recebe `security`.
- `PATCH /api/admin/notifications/:id`: `{action:"read"|"archive"|"restore"}`; resposta `{updated,unread}`.
- `POST /api/admin/notifications/bulk`: `{action:"read_all"|"archive_read"}`; resposta `{updated,unread}`.

Todos os PATCH/POST exigem JSON, Origin exata e revalidação de sessão. Estados persistidos no SQLite, links internos pré-definidos pelo servidor, envio in-app por polling (30 segundos), nenhuma integração de WebSockets, WhatsApp, e-mail ou push. **Build, testes reais e CircleCI no HEAD ainda pendentes**.

---

## Recuperação de licença e catálogo de planos (schema v14/v15, branch em revisão)

**Status: implementação interna sem gateway financeiro.** Fonte: `server/billing-recovery.mjs`, `server/billing-plans.mjs`, `server/subscriptions.mjs`.

- `POST /api/admin/billing/recovery/grace`: `{companyId,days:7,idempotencyKey}`; apenas proprietário autenticado e MFA em produção. Extensão por 7 dias a partir de `period_end`, somente uma vez por período; recusa gateway, cancelamentos, janela muito antiga, ID duplicado com intenção diferente, origem inválida ou sessão revogada.
- `POST /api/admin/billing/plans`: cria `{code,name,monthlyCents,annualCents,maxUsers,maxTerminals,locations,features}`. Preços em centavos BRL, benefícios como `string[]` (1 a 12). Requer owner ativo.
- `PATCH /api/admin/billing/plans/:code`: mesmo corpo + `expectedVersion`. Cada alteração cria versão imutável, sem reajuste retroativo. `PLAN_VERSION_CONFLICT` (409) em edição concorrente.
- `POST /api/admin/billing/plans/:code/archive`: `{expectedVersion}` arquiva sem interromper contratos vigentes; recusa arquivar último plano ativo.
- `GET /api/admin/billing`: inclui preços/benefícios de catálogo versionado, `archived` e `version`, sem contabilizar receita fictícia. Nas licenças, `planVersionId` e dados de contrato podem ser consultados via serviço.
- Fila `billing_recovery_notices` prepara lembretes idempotentes, **não realiza entregas**. A rotina roda com o timer backend e respeita `grace_until`.

Detalhes, QA e restrições de deploy: [BILLING_RECOVERY_AND_PLANS_2026-11-20.md](BILLING_RECOVERY_AND_PLANS_2026-11-20.md).

---

## Módulo de assinaturas administrativas (schema v13, branch experimental)

- **GET** `/api/admin/billing?page=1&limit=25&search=`: exige sessão Superadmin ativa; retorna planos Core/Pro/Prime, indicadores honestos, empresas e status da licença. `page` e `limit` aceitam inteiros decimais positivos sem zeros à esquerda. O limite padrão é 25 e o máximo é 50. `paidMrrCents=0` e `paymentsConfigured=false` enquanto não existir integração real de cobrança.
- **POST** `/api/admin/billing/subscriptions`: exige Superadmin **platform owner** ativo, sessão atual verificada na transação SQLite, MFA em produção, origem exata e JSON `{companyId,planCode,action,idempotencyKey}`. `planCode` é `core|pro|prime`; `action` é `trial|courtesy|cancel|suspend`; UUIDs válidos. `trial` ativa 14 dias uma única vez na história da empresa, `courtesy` libera 30 dias sem cobrança e `cancel` encerra a licença imediatamente. `suspend` exige empresa ativa com licença vigente, preserva plano, prazos e cadastro e bloqueia a licença de imediato. Uma licença inelegível para suspensão retorna **409 `SUBSCRIPTION_NOT_SUSPENDABLE`**. A tentativa de modificar licença `gateway` é recusada. Repetir o cancelamento com a mesma chave retorna a resposta original. Outra chave para uma licença já cancelada retorna **409 `SUBSCRIPTION_CANCELED`** sem alterar a data ou registrar novo evento. Eventos e request keys permanecem auditáveis e idempotentes.

**Sem checkout e sem webhook de provedor neste release.** As operações acima **não cobram dinheiro**. A expiração é temporal e revalidada na consulta `accessForCompany`, não depende de um job de precisão cronológica. As futuras APIs Food precisarão invocar `accessForCompany` em cada transação operacional; ainda não existem operações Food.

Documento de arquitetura, fontes do benchmark e custos estimados: [BILLING_PLANS_2026-11-20.md](BILLING_PLANS_2026-11-20.md).

---

## Segurança transacional das APIs administrativas (20/11/2026)

A autorização **não fica congelada** quando o corpo HTTP começa a ser lido. Para `POST /api/admin/companies`, `PATCH /api/admin/companies/:id`, `POST /api/admin/companies/:id/provision` e mutações em `/api/admin/companies/:id/team`, o backend revalida `active=1`, `role=superadmin` e `platform_role IN ('owner','admin')` na mesma transação SQLite que atualiza os dados. Em produção também exige MFA atualmente configurado. Se a conta perder autorização durante a requisição, a alteração é negada com **403 `ADMIN_READ_ONLY`** (empresas/provisionamento) ou **403 `TEAM_FORBIDDEN`** (equipe).

Nas mutações globais `/api/admin/team` e `/api/admin/team/invitations`, o proprietário ativo é revalidado dentro da transação, inclusive com MFA atual no modo de produção; falhas são **403 `PLATFORM_TEAM_FORBIDDEN`**. Não confundir esse endurecimento com cadastro de uma API pública nova. Regressões: `tests/security-authz-race.test.mjs` e `tests/security-platform-mfa-tx.test.mjs`. Evidências em [SECURITY_DEEP_HOMOLOGATION_2026-11-20.md](SECURITY_DEEP_HOMOLOGATION_2026-11-20.md).

---

## Convites de administradores da plataforma (schema v12, branch de desenvolvimento)

**Proprietário ativo e autenticado** gerencia convites em `GET/POST /api/admin/team/invitations` e `DELETE /api/admin/team/invitations/:tokenHash`. POST exige `{email,role,phone?,password,code?}`, Origin exata, confirmação da senha do owner e MFA quando existente. O token retornado só pode ser copiado uma vez, expira após 48 horas e é armazenado somente em SHA-256. `GET` lista estado, datas e destinatário, sem revelar token ou telefone completo. Reemissão significa criar novo convite; o anterior é revogado.

**Destinatário:** `POST /api/platform/invitations/preview` com `{token}`; `POST /api/platform/invitations/otp/start` com `{token}` se conta nova (WhatsApp Meta habilitado, OTP de cinco minutos); `POST /api/platform/invitations/accept` com `{token,password,code?}` para aceitar e criar sessão. Conta existente exige autenticação na conta correspondente, senha atual e MFA se ativado; conta nova exige OTP real no número fornecido no convite e senha nova. Em produção, MFA deve ser configurado antes de acessar Superadmin. Nenhum link sozinho cria acesso administrativo. Consulte [PLATFORM_ADMIN_INVITATIONS.md](PLATFORM_ADMIN_INVITATIONS.md).

---

## API da equipe administrativa da plataforma (schema v11, branch de desenvolvimento)

As rotas abaixo são diferentes da equipe de cada empresa, documentada em [TEAM.md](TEAM.md). Somente `users.role='superadmin'` autenticado pode consultar; mutações exigem `users.platform_role='owner'`, senha atual, MFA se habilitado, Origin exata e JSON com as propriedades previstas. Cargos: `owner|admin|viewer`.

- `GET /api/admin/team?page=1&limit=20&search=`: consulta paginada, contagens e auditoria recente. Todos os cargos da plataforma podem consultar. Contém `canManage` e `myRole`; sem segredo.
- `POST /api/admin/team`: corpo `{email,role,password,code?}`; promove **conta ativa já existente**. 201, 400 entrada inválida, 401 senha inválida, 403 sem permissão/origin, 404 conta inexistente, 409 já é admin, 429 rate limit.
- `PATCH /api/admin/team/:userId`: corpo `{role,password,code?}`; alteração atômica de cargo, exige owner e confirma identidade.
- `DELETE /api/admin/team/:userId`: corpo `{password,code?}`; retira `role=superadmin` e revoga sessões. Não apaga conta nem memberships de empresas.

Bloqueios: `SELF_CHANGE_FORBIDDEN` e `LAST_PLATFORM_OWNER`. `ADMIN_READ_ONLY` bloqueia alterações em empresas/equipes da empresa para papel viewer, também no backend. `GET /api/auth/me` e respostas de login agora expõem `user.platformRole` (ou `null` para usuário comum). Migração aditiva SQLite v11 preserva os Superadmins antigos como owners. Documentação: [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md).

---

## Autenticação WhatsApp OTP (PR #127, schema v7)

GET /api/auth/whatsapp/availability (público); GET /api/auth/whatsapp/status (autenticado); POST /api/auth/whatsapp/login/start {phone} (202 genérico); POST /api/auth/whatsapp/login/verify {phone,code,mfaCode?} (cookie após COMMIT); POST /api/auth/whatsapp/link/start {phone,password,code?} (sessão, senha e MFA quando ativo); POST /api/auth/whatsapp/link/verify {phone,code} (sessão e OTP); POST /api/auth/whatsapp/unlink {password,code?} (sessão, senha e MFA). Todos os POST exigem Origin exata, JSON e códigos de curta duração. Ver [WHATSAPP_AUTH.md](WHATSAPP_AUTH.md). A API Meta ainda depende de credenciais reais.

# API HTTP do Planora: contrato implementado

**Fonte:** `server/app.mjs`, `server/admin.mjs`, `server/provisioning.mjs`, `src/lib/auth-client.ts`. API interna **same-origin** `/api`; **não** é API pública versionada nem plataforma de multi-tenancy.

## Regras transversais

- GETs respondem JSON, exceto quando não houver conteúdo. POST/PATCH exigem `Origin` exatamente igual a `APP_ORIGIN` e `Content-Type: application/json` (aceita parâmetros como charset); body limitado a **8192 bytes**. Nenhum CORS `*`.
- Sessão no cookie `planora_session` em dev ou `__Host-planora_session` em produção; HttpOnly, SameSite=Strict, Path=/, Secure em produção. UI usa `fetch(...,{credentials:'same-origin',cache:'no-store'})`.
- Status comuns: 200 OK, 201 criado, 204 sem corpo, 400 entrada inválida, 401 não autenticado/credenciais/MFA, 403 Origin ou papel insuficiente, 404 rota/recurso, 405 método inválido em auth, 409 conflito, 413 corpo grande, 415 Content-Type, 429 limit, 500 erro interno sanitizado.
- Formato usual de erro: `{"code":"CODIGO","message":"Texto em PT-BR"}`; algumas rotas desconhecidas retornam apenas `{"code":"NOT_FOUND"}`. **Não** depender de texto `message` para lógica de frontend, usar `code`.
- `GET /api/health` não exige sessão e verifica apenas SQL `SELECT 1`, respondendo `{"ok":true}` no sucesso.
- Todas as rotas `/api/admin/*` exigem sessão válida e papel `superadmin` **atual no banco**, não papel cacheado no frontend.

## Autenticação e sessão

| Método | Rota | Entrada | Retorno |
|---|---|---|---|
| GET | `/api/auth/me` | cookie | `{user}`; 401 sem sessão |
| POST | `/api/auth/login` | `{email,password,code?}` | `{user}` + cookie; 401 `MFA_REQUIRED` se 2FA pendente |
| POST | `/api/auth/logout` | `{}` | 204; expira cookie e sessão atual |
| POST | `/api/auth/logout-all` | `{password,code?}` | 204; revoga todas as sessões |
| POST | `/api/auth/change-password` | `{password,newPassword,code?}` | 204; revoga sessões |
| GET | `/api/auth/mfa/status` | cookie | `{mfaEnabled,remainingRecoveryCodes}` |
| POST | `/api/auth/mfa/start` | `{password}` | `{secret,otpauthUrl,expiresInSeconds:600}` |
| POST | `/api/auth/mfa/confirm` | `{code}` | `{recoveryCodes:[...],message}`; cria sessão substituta |
| POST | `/api/auth/mfa/disable` | `{password,code}` | `{mfaEnabled:false}`; cria sessão substituta |
| POST | `/api/auth/mfa/recovery/rotate` | `{password,code}` | `{recoveryCodes:[...]}` |
| GET | `/api/admin/mfa-recovery` | cookie Superadmin | `{requests:[...]}` |
| POST | `/api/admin/mfa-recovery/:id/approve` | `{password,code}` | `{request}`; aprovador Superadmin diferente do solicitante e do titular, após espera mínima (`MFA_RECOVERY_MIN_WAIT_MS`, padrão 15 min) e dentro de 24 h |
| POST | `/api/admin/mfa-recovery/:id/cancel` | `{}` | `{request}` |

Recuperação de MFA em duas pessoas (#67, schema v25): o CLI de passo único
foi removido. Passo 1, no shell: `disable-mfa <email> --requested-by
<superadmin@email> [--reason ...]` só abre a solicitação. Passo 2, na API
acima. Passo 3, no shell: `disable-mfa --execute <request-id>` desliga o
MFA, apaga os recovery codes e revoga todas as sessões do titular. Não há
UI de Superadmin para aprovação. **Os recovery codes antigos foram
invalidados pela segregação de chave (v25)** — reemitir com
`POST /api/auth/mfa/recovery/rotate` após o deploy.

Rate limit de API (schema v25): janela fixa de 60 s por escopo, por usuário
(ou por IP sem sessão), antes do roteamento em `/api/*` (exceto
`/api/health`): Food 300, admin/tenant 180, billing 60, auth 120 req/min
autenticado (limites menores anônimos). Excedido: 429 `TRY_LATER` com
`Retry-After: 60`. Os buckets de login e de ações sensíveis continuam
separados e mais restritos.

`auth_audit` registra IP, user-agent e detalhes, com hash chain SHA-256
(`prev_hash`/`entry_hash`). Verificar: `node server/cli.mjs audit-verify`;
exportar JSONL: `node server/cli.mjs audit-export`. Excluir empresa não
apaga mais o `tenant_audit` (v25: `company_id` anulável,
`ON DELETE SET NULL`, `company_id_retained` com o UUID original).

`user` público: `{id:string,email:string,role:"user"|"superadmin",mfaEnabled:boolean}`. Sem campos de nome ou telefone. Usuários são criados/promovidos **apenas por CLI local**.

Exemplo de login:

~~~json
{"email":"admin@exemplo.com","password":"SENHA_DIGITADA_NO_CLIENTE"}
~~~

Se MFA estiver ativo e `code` não for informado, o servidor retorna HTTP 401:

~~~json
{"code":"MFA_REQUIRED","mfaRequired":true,"message":"Digite o código do autenticador."}
~~~

Na próxima tentativa, repetir e-mail + senha + código TOTP (6 dígitos) ou código de recuperação. Segredo TOTP da etapa `start` é altamente sensível: o QR deve ser gerado no próprio navegador, não enviado a terceiros, não logado e não persistido.

## Superadmin: painel

**GET `/api/admin/overview`** retorna:

~~~json
{
  "summary": {
    "totalCompanies": 0,
    "activeCompanies": 0,
    "inactiveCompanies": 0,
    "newThisMonth": 0,
    "notConfiguredCompanies": 0
  },
  "trend": [{"month":"2026-11","label":"nov","total":0,"newCompanies":0}],
  "weeklyTrend": [{"label":"16 de nov.","newCompanies":0}],
  "platforms": [{"id":"food","name":"Planora Food","companies":0}],
  "companies": [],
  "activity": []
}
~~~

O objeto acima é **exemplo ilustrativo do formato, não amostra de dados reais**, e arrays reais possuem 12 meses e 7 semanas; os valores e rótulos dependem da data. A propriedade `platforms` é legada por compatibilidade e **não deve ser apresentada no Superadmin**.

`companies`: no máximo 5 recentes. `activity`: até 8 eventos do `admin_audit` com `{id,event,companyName,details,createdAt}`; `details` inclui `previousStatus` e `status` para transição, ou `setupStatus` na criação.

## Superadmin: empresas

### GET `/api/admin/companies?search=&status=&page=&limit=`

- `search`: nome, no máximo 100 chars; `%`, `_` e `\` tratados como literais, sem SQL injection.
- `status`: `all` (padrão), `active`, `inactive`.
- `page`: inteiro >=1 e <=1.000.000; páginas acima do fim são ajustadas para última página.
- `limit`: inteiro 1..100, padrão 20.
- Resposta: `{companies:Company[],total:number,page:number,limit:number,pages:number}`.

`Company` público:

~~~json
{
  "id": "UUID",
  "name": "Empresa Exemplo",
  "phone": "(17) 99999-9999",
  "platform": "food",
  "status": "active",
  "setupStatus": "not_configured",
  "createdAt": 0
}
~~~

`createdAt` é timestamp Unix em **milissegundos**; `0` acima é só placeholder de contrato.

### POST `/api/admin/companies`

~~~json
{
  "name": "Empresa Exemplo",
  "phone": "(17) 99999-9999",
  "platform": "food",
  "idempotencyKey": "UUID-V4-GERADO-PELO-CLIENTE"
}
~~~

- Nome: 3..100 caracteres após trim/compressão de espaços. Telefone: opcional, 8..25 caracteres em padrão numérico/pontuação permitido.
- `platform` opcional, quando presente só aceita `food` por compatibilidade.
- `idempotencyKey` é opcional no **contrato legado** mas **obrigatório como convenção de novos clientes**; UUID válido. A UI gera `crypto.randomUUID()` e preserva a chave durante retry.
- Primeira solicitação: **201 `{company}`**. Repetição com mesma chave, mesmo operador e mesmo payload normalizado: **200 `{company}`**, sem outra linha/audit. Chave com payload diferente ou outro operador: **409 `IDEMPOTENCY_CONFLICT`**.
- Grava `companies`, `company_settings` (locale pt-BR, moeda BRL, timezone America/Sao_Paulo) e auditoria sob transação.
- Retorna `status='active'` (cadastro habilitado), `setupStatus='not_configured'`. **Não provisiona tenant/workspace Food, PDV ou mesas.**

### PATCH `/api/admin/companies/:id`

~~~json
{"status":"inactive"}
~~~

- `:id` deve ser UUID validado. Aceita apenas `active` ou `inactive`.
- 200 `{company}` com status final. 404 `COMPANY_NOT_FOUND` se inexistente; 400 `INVALID_STATUS` se inválido.
- Quando há transição, registra em `admin_audit` `previousStatus` + `status` e `actor_id`. Repetir mesmo status não gera novo evento.
- Essa rota **não altera** `setupStatus` nem desativa serviços Food (inexistentes).

## Exportação administrativa de empresas (integração de planilhas)

**GET `/api/admin/companies/export.csv?search=&status=`**: exige sessão válida e papel Superadmin consultado no DB, assim como as demais rotas admin. Aceita `search` (nome, até 100 caracteres, escape de metacaracteres SQL) e `status` (`all`, `active`, `inactive`, padrão `all`). Entrada inválida: HTTP **400 `INVALID_FILTER`** em JSON. Login ausente: 401; usuário comum: 403.

Quando válido retorna **200 `text/csv; charset=utf-8`** como anexo `planora-empresas.csv`, BOM UTF-8, separador `;`, campos em aspas e células protegidas contra prefixos de fórmulas (com limitações descritas em [INTEGRATIONS.md](INTEGRATIONS.md)). Colunas: ID, Empresa, Telefone, Status, Ambiente, Cadastro UTC. A exportação usa uma conexão SQLite de leitura separada para manter a visão do início da consulta enquanto transmite os dados. Datas de cadastro inválidas aparecem como células vazias. Se a transmissão falhar após começar, a conexão é encerrada. Cada operação válida registra `admin.companies_exported` em `auth_audit`. **Não é API do Google Sheets/Excel nem sincronização.**

## Isolamento multiempresa v4

Sem acesso implícito de Superadmin aos dados dos tenants; autenticação real `requireUser` e vínculo `company_memberships` verificado em SQLite, com empresa e usuário ativos. Rotas novas, úteis para a futura interface Food, mas **não** implementam provisionamento nem operação de restaurante.

| Método | Rota | Proteção / resultado |
|---|---|---|
| GET | `/api/tenants` | Sessão obrigatória; `{companies:[{id,name,setupStatus,permission,role}]}` para empresas ativas explicitamente vinculadas |
| GET | `/api/tenants/:companyId/settings` | Membro ativo da empresa ativa; `{settings:{companyId,locale,currency,timezone}}` |
| PATCH | `/api/tenants/:companyId/settings` | `role='owner'|'manager'`, Origin exata, JSON `{timezone:'America/Sao_Paulo'}`; somente empresa autorizada; retorna `{settings}` e audita mudanças |
| GET | `/api/admin/companies/:companyId/isolation` | Apenas Superadmin; `{isolation:{companyId,name,status,setupStatus,settings,members:{total,owners,active}}}`; sem dados operacionais Food |

Erro 404 `TENANT_NOT_FOUND` para tenant inexistente, inativo ou sem vínculo, independentemente de ser Superadmin; 403 `TENANT_READ_ONLY` para membro autorizado sem permissão de escrita; 400 `INVALID_TENANT_SETTINGS` para payload inválido; 401 sem sessão. `PATCH` não aceita `companyId` no body e exige Origin correta. A v5 acrescenta `role` granular `owner/manager/waiter/cashier/viewer` mantendo `permission` v4 por compatibilidade. Gestão de equipe e convites estão documentadas em [TEAM.md](TEAM.md).

Para detalhes de segurança, migração e regras dos futuros pedidos/mesas, veja [TENANCY.md](TENANCY.md).

## Gestão de equipe e convites (v5)

- `GET/POST /api/admin/companies/:companyId/team` e `GET/POST /api/tenants/:companyId/team`: lista de membros/convites e emissão de link; Superadmin na rota administrativa, owner/manager na rota tenant, empresa ativa.
- `PATCH /api/.../:companyId/team/members/:userId` com `{role}`; `DELETE /api/.../:companyId/team/members/:userId` para revogar; `DELETE /api/.../:companyId/team/invitations/:tokenHash` para cancelar convite.
- `POST /api/team/invitations/preview` com JSON `{token}` confirma um token ativo sem colocá-lo na URL; exige `Origin` exata e `Content-Type: application/json`. `POST /api/team/invitations/accept` aceita `{token,password?}`. Novo usuário define senha; conta existente **deve estar autenticada** e ter o e-mail correspondente. Token não aparece em paths de requisições, listas ou logs de acesso HTTP. A rota antiga `GET /api/team/invitations/:token` retorna 404.
- Troca/revogação de cargos autorizada no servidor, no escopo do tenant, impedindo remoção do último proprietário ativo e autoalteração do vínculo. Alterações/convites auditados.
- **Link manual, sem verificação automática de e-mail e sem integração paga.** Não expor convites publicamente. Veja matriz RBAC, contrato de erro, segurança e aceitação em [TEAM.md](TEAM.md).

## Segurança, erros e detalhes de implementação

- Ações sensíveis exigem reautenticação, e MFA exigirá código quando ativo.
- `TRY_LATER` (429) pode ocorrer por limites persistidos de IP/conta ou por saturação das verificações scrypt.
- Origin divergente gera 403 `ORIGIN_REJECTED`; Content-Type incorreto gera 415 `UNSUPPORTED_MEDIA_TYPE`.
- Segredo de QR/recuperação não deve entrar em logs, pesquisas, armazenamento persistente no navegador nem telemetria.
- **Existem** endpoints Food completos desde a v18: mesas, comandas, pedidos,
  caixa/turnos, estoque, delivery, impressão e relatórios — ver as seções Food
  acima. **Não existem** endpoints de emissão fiscal (só `GET .../food/fiscal/status`
  com stub `not_connected`), gateway de pagamento, Gemini ou WhatsApp Business API.
  O PDV de balcão não existe (só canais `table` e `delivery`); o catálogo de planos
  anuncia "Caixa manual e turnos", não "PDV e caixa". Se forem adicionados, atualizar
  este contrato e testes HTTP na mesma PR.

## LGPD — privacidade do titular

- `GET /api/auth/privacy/export` (autenticado): devolve os dados do próprio
  titular — conta (sem segredos), sessões (só datas), vínculos, convites recebidos
  e metadados de eventos de auth e Food. Nunca serializa hashes de senha/MFA/
  sessão, segredos, tokens ou `details_json` de eventos Food.
- `POST /api/auth/privacy/delete-account` com `{password, confirmEmail, code?}`:
  exige senha atual + fator MFA quando ativo + confirmação do e-mail exato.
  Exclusão por anonimização (`excluido-<aleatório>@anonimo.planora.local`,
  `active=0`, `password_hash='deleted'`); recusas fail-closed 409
  `SOLE_PLATFORM_OWNER` e `LAST_COMPANY_OWNER`. Auditoria `auth.account_deleted`
  preservada. Testes em `tests/privacy.test.mjs`.
- `POST /api/tenants/:companyId/food/privacy/anonymize-customer` com
  `{customerName}` (owner/manager, nome exato): anonimiza `customer_name`/
  `guest_name` para `Cliente removido (LGPD)` e zera `delivery_address`,
  preservando valores, itens, datas, status, pagamentos e turnos de caixa.
  Auditoria `food.customer_anonymized` com contagens apenas, nunca o nome.
- Detalhes, inventário de dados, bases legais, retenção e o que ainda falta:
  ver [LGPD.md](LGPD.md). Decisões fiscal/pagamento: ver
  [DECISOES_FISCAL_PAGAMENTO.md](DECISOES_FISCAL_PAGAMENTO.md).

## Provisionamento v6 e leitura de workspace

| Método | Rota | Autorização | Retorno |
|---|---|---|---|
| `POST` | `/api/admin/companies/:id/provision` | Superadmin, Origin exata, JSON `{}`, empresa ativa | `201 {workspace,replayed:false}` ou `200 {workspace,replayed:true}`; 404 se ausente, 409 se inativa |
| `GET` | `/api/admin/companies/:id/isolation` | Superadmin | `isolation.workspace` com estado e contagens técnicas (junto aos metadados existentes) |
| `GET` | `/api/tenants/:id/workspace` | Membro ativo de empresa ativa | `{workspace}`; 404 sem vínculo/empresa inativa, inclusive Superadmin sem membership explícito |

`workspace` contém `companyId,companyActive,status,schemaVersion,attempts,readyAt,errorCode,counts:{categories,tables}`. `status=ready` exige registro de provisionamento, raiz técnica e `companies.setup_status=ready`. A criação normal via `POST /api/admin/companies` já provisiona um workspace **vazio e transacional**. Não implica API Food operacional. Detalhes: [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Administração de empresas: edição e histórico

### \`PATCH /api/admin/companies/:id\` (Superadmin)

Requer sessão Superadmin, \`Origin\` same-origin exata e \`Content-Type: application/json\`. Aceita **somente** um ou mais campos opcionais:

| Campo | Regras |
|---|---|
| \`name\` | String, remove espaços extremos e compacta espaços internos; tamanho final 3–100 caracteres |
| \`phone\` | String; vazio remove o telefone; quando presente, 8–25 caracteres com dígitos, espaços, \`+\`, \`-\` e parênteses |
| \`status\` | \`active\` ou \`inactive\` |

Não permite atualizar IDs, plataforma, dono, \`setup_status\`, informações de provisionamento, data nem vínculos. Campos desconhecidos, corpo vazio e valores inválidos retornam 400. Empresa ausente retorna 404. A resposta é \`200 {company,changed}\`. Mudanças são transacionais; repetição sem alteração real não cria evento de auditoria. Alterações de nome/telefone geram \`admin.company_updated\` contendo apenas nomes dos campos alterados, **sem copiar o valor de telefone no log**. Mudanças de status continuam gerando \`admin.company_status_changed\`.

### \`GET /api/admin/companies/:id/activity?page=1&limit=10\` (Superadmin)

Histórico **da empresa especificada** obtido de \`admin_audit\`, separado de qualquer dado Food privado. \`page\` inteiro positivo até 100000; \`limit\` inteiro 1–50. Retorna \`200 {events,total,page,pages,limit}\`, sendo cada evento \`{id,event,createdAt,actorEmail}\`. **Não** devolve \`details_json\` nem segredos. ID inexistente retorna 404; paginação inválida retorna 400; usuários sem cargo Superadmin não têm acesso (403).

## Proteção de convites no modo de produção (17/11/2026)

`POST /api/team/invitations/preview` retorna agora `invitation.selfRegistrationAllowed: boolean`; o valor é `false` no modo de produção. `POST /api/team/invitations/accept` sem uma sessão válida de conta existente, para um convite válido a e-mail ainda não registrado, retorna 403 `INVITE_IDENTITY_VERIFICATION_REQUIRED`, sem registrar usuário ou consumir o convite. Para aceitação em produção, criar e autenticar a conta por procedimento administrativo de identidade; a API confere a igualdade do e-mail. Dev/test mantém cadastro via link. Consulte [TEAM.md](TEAM.md).


### Perfil e painel administrativo por empresa

- `GET /api/admin/companies/:id/details`: requer Superadmin autenticado (`owner`, `admin`, `viewer` com leitura). Responde `{details:{company,slug,createdByEmail,isolation,subscription}}`. `company` contém os dados reais do cadastro; `isolation` resume preferências, quantidades de membros e estado técnico do workspace; `subscription` descreve a licença efetiva. Retorna 401/403 sem autorização e 404 para UUID inexistente/inválido. **Não retorna dados operacionais privados do tenant nem cria um contexto de impersonação.**
- `PATCH /api/admin/companies/:id/settings` com JSON exato `{ "timezone": "America/Sao_Paulo" }`: requer Origin exata, sessão ativa, Superadmin com poder de escrita e MFA em produção. Fuso IANA é validado com Intl; a operação revalida autorização e status ativo dentro do `BEGIN IMMEDIATE`, atualiza apenas `company_settings.timezone` da empresa selecionada e grava `tenant_audit` e `admin_audit`. Resposta `{settings:{companyId,timezone},changed}`. Repetição idêntica é no-op (sem auditoria duplicada), status inativo/empresa ausente retorna 404, viewer 403, corpo inválido 400. A API nunca altera papéis nem concessões de acesso.

A navegação `/superadmin/companies/:id` e `.../:id/painel` é SPA, não endpoint de autenticação. Não substituir uma sessão de proprietário por sessão administrativa.
