## Validação de licenças e prorrogação (21/11/2026)

A criação de uma avaliação verifica na transação se já existe licença vigente, inclusive em carência. Se existir, a API responde `LICENSE_ALREADY_ACTIVE` (409) e preserva a assinatura. A prorrogação exige os campos `companyId` e `idempotencyKey` como strings UUID. Tipos incompatíveis retornam `INVALID_RECOVERY` (400).

## Correção de duplicidade após prorrogação (21/11/2026)

Na fila local, `period_end` identifica o prazo associado ao aviso: para `access_suspended`, é o prazo efetivo de acesso, considerando carência; para outros tipos, é o fim original do período da assinatura. Assim, uma segunda suspensão após extensão gera seu próprio registro e cada prazo continua idempotente. Registros antigos que usaram o fim original são reconhecidos quando `created_at` for igual ou posterior ao prazo estendido; históricos antigos com tempo ambíguo não permitem distinção perfeita. Não há envio automático de avisos.

# Planora | Recuperação de licenças e catálogo versionado

**Data:** 20/11/2026. **Status:** em desenvolvimento, PR empilhada sobre #137. Ainda NÃO há cobrança recorrente real, gateway conectado ou Planora Food operacional.

## 1. Recuperação de licença (backend primeiro)

- `server/billing-recovery.mjs`: `queueRecoveryNotices(db,now)` prepara **filas persistentes e idempotentes** para aviso 3 dias antes da expiração, período de graça e acesso suspenso. `billing_recovery_notices.status='queued'` é fila local, **não prova envio de e-mail/WhatsApp**. Não há transporte configurado nem anúncios de cobrança. A fila de preparação é executada pelo timer da API junto ao processamento de expirações; uma consulta `accessForCompany` continua bloqueando acesso expirado mesmo se o timer falhar.
- `grantRecoveryGrace`: concessão manual **uma única vez**, de 7 dias contados do vencimento original, no máximo até essa janela terminar. Não é possível conceder mais de uma extensão no mesmo ciclo. Exige owner ativo (revalidado na transação), Origin exata via API, sessão válida, MFA em produção, UUID de idempotência, transação SQLite, auditoria do evento `subscription.grace_extended`. Não pode reabrir cancelamento, nem prolongar licença gerenciada pelo gateway sem conciliação financeira. Para uma nova cortesia manual, usar fluxo específico de cortesia já existente.
- `expireSubscriptions`: respeita `grace_until` para todas as fontes, evitando cortar acesso antes do prazo concedido; após vencimento efetivo marca suspenso e emite evento auditável uma única vez. `companies.status`, clientes, dados do estabelecimento e registros de equipe permanecem intactos.
- Rotas: POST `/api/admin/billing/recovery/grace` com `{companyId,days:7,idempotencyKey:uuid}`. **Não há endpoint de reativação por pagamento sem gateway**; liberação manual por cortesia exige proprietário e não gera receita.
- Schema v14: `billing_recovery_notices` com unicidade por empresa, tipo e período, sem entrega automática. Antes de um provedor real entrar, implementar despachante autorizado com consentimento e status real de entrega, sem fingir mensagens enviadas.

## 2. Gestão de planos versionados

Schema v15 adiciona:
- `billing_plans`: código comercial estável, nome, versão atual e momento de arquivamento.
- `billing_plan_versions`: **histórico imutável** com `monthly_cents`, `annual_cents`, cotas e benefícios. Alterar um preço gera nova linha e nunca edita a versão anterior.
- Reconstrução **transacional** de `billing_subscriptions` para substituir o CHECK antigo que só aceitava 3 códigos, com `plan_version_id` referenciando o contrato específico. Dados v13 originais são copiados integralmente. Upgrade de arquivo legado v13 foi executado no sandbox e confirmado; testar restauração de backup criptografado e ambiente real antes do merge.
- Planos seed: Core (R$79,90), Pro (R$149,90) e Prime (R$249,90) permanecem; novos planos aceitam códigos estáveis. Só os ativos podem receber novas licenças. Arquivados continuam atendendo contratos e auditoria anteriores, não podem ser ativados novamente. Não permitir arquivar o último plano ativo.
- Back-end `server/billing-plans.mjs`: `listBillingPlans`, `saveBillingPlan`, `archiveBillingPlan`, `findAssignablePlan`. Valida e limita preços em centavos, descontos anuais, número de usuários, terminais, filiais, lista de benefícios, conflitos de versão e RBAC owner+MFA+sessão dentro de BEGIN IMMEDIATE. Eventos de CRUD no `admin_audit` com entidade `billing_plan`.
- API:
  - `GET /api/admin/billing` inclui catálogo e situação de contratos; leitura Superadmin.
  - `POST /api/admin/billing/plans` cria especificação integral.
  - `PATCH /api/admin/billing/plans/:code` edita com `expectedVersion` para evitar sobrescrever edição concorrente.
  - `POST /api/admin/billing/plans/:code/archive` arquiva com `{expectedVersion}`.
  - `POST /api/admin/billing/subscriptions` preserva `plan_version_id` no contrato; alteração explícita de plano/cortesia atribui a versão então vigente.
- UI centralizada em **Superadmin → Financeiro** (`/superadmin/financeiro`), mantendo `/superadmin/billing` como rota legada. Cabeçalho e menu usam Financeiro; quatro indicadores mostram empresas, licenças com acesso, licenças em recuperação (contagem global, fora da paginação) e suspensas. Planos são listados de forma compacta, com **Gerenciar planos** em diálogo de criar/editar/arquivar. A listagem de empresas permite teste, cortesia, cancelamento e **Prorrogar 7 dias** quando elegível. Não adicionar uma aba grande de inadimplência.
- **Atenção:** cotas do Food são catálogo comercial, **não** funcionalidade operacional ainda implantada ou protegida; no desenvolvimento Food, exigir consultas `accessForCompany` com validação de limite dentro das operações de negócio.

## Regras importantes e pendências

- **Não há cobrança real, webhook, conciliação bancária, emissão de boleto, fatura paga ou MRR comercial.** Dunning para inadimplência de pagamentos só ficará operacional com eventos autenticados do gateway, pagamento confirmado e tratamento idempotente. Nunca marcar parcela paga a partir de payload sem verificação do provedor.
- Pagamentos validados futuramente deverão reativar a licença por transação segura, sem alterar histórico de contrato ou cobrar em duplicidade. Avaliar OWASP [Webhook Security](https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html) e [Payment Gateway Integration](https://cheatsheetseries.owasp.org/cheatsheets/Third_Party_Payment_Gateway_Integration_Cheat_Sheet.html).
- A adoção de plano novo não reajusta assinaturas existentes automaticamente; aumento de preço só atinge nova contratação ou mudança expressamente autorizada. Testar migração v13→v15 em cópia real e restore criptografado antes do deploy.
- Skills pesquisadas: `vercel/react-best-practices`, `vercel/create-a-backend` e skill oficial `https://ui.shadcn.com/docs/skills`.
- QA específico executado em sandbox Node24: **30/30 casos específicos verdes**: `billing.test` (11), `billing-http.test` (4), `billing-recovery.test` (5), `billing-plans.test` (6), `billing-management-http.test` (3). Houve correção de rota regex durante o ciclo RED/GREEN. Não confundir esses testes com `npm test`/build e lint executados com sucesso; E2E completos.
- `main` não foi alterada; exigir validação no CircleCI do HEAD exato, revisão de código, E2E, build e restore/migração antes de merge ou uso com dinheiro real.
