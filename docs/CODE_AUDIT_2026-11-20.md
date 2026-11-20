# Planora | Auditoria de código: encontrar → comprovar → corrigir

**Data:** 20/11/2026  
**PR:** #138 (branch `feat/billing-recovery-plan-management-20261120`, empilhada sobre #137 e #136; sem merge na `main`)  
**Escopo:** revisão orientada a defeitos dos serviços de autenticação, equipe e convites, dados por empresa, licenças/planos, recuperação, SQLite/migrações/backup, frontend do Superadmin, configuração de deploy e testes. Não constitui inspeção manual exaustiva de todas as linhas, pentest nem aprovação de produção.

## Método e proveniência

1. Conferir contratos entre HTTP, serviços, consultas SQL e frontend e identificar invariantes de segurança, idempotência e isolamento.
2. Exigir uma causa verificável antes de corrigir. Quando possível, produzir regressão que falhe no caso vulnerável ou um teste determinístico demonstrando a condição.
3. Alterar o mínimo necessário e adicionar testes que cubram a fronteira da falha.
4. Construir ambiente isolado a partir de snapshot de código anterior; sincronizar **67 arquivos de código/teste** que divergiam do GitHub, com conferência de hash. **179/179** arquivos de runtime, testes e configuração relevantes correspondiam aos Git blobs da branch, em Node **v24.22.3**.
5. Rodar testes de módulos afetados, suíte Node completa, produção simulada, estresse, recuperação, lint, build e Playwright. Todo resultado se refere ao código no sandbox, não ao CircleCI oficial.

## Achados confirmados e remediações

| ID | Encontrar (arquivo) | Comprovação / causa | Corrigir | Regressão / resultado |
|---|---|---|---|---|
| BILL-01 | `server/subscriptions.mjs`: a resposta de `changeSubscription` trazia atributos do contrato nulos | `rowForCompany` consultava somente `billing_subscriptions`, mas `effective` precisava dos preços e limites em `billing_plan_versions` | JOIN com a versão imutável do plano na consulta da resposta | `tests/billing-plans.test.mjs`: preço, limites e replay idempotente agora batem com `accessForCompany` |
| BILL-02 | `billingOverview` lia todas as assinaturas com `.all()` para calcular poucos contadores | Consulta paginada no frontend não limitava alocação na API; memória linear no total de contratos | Agregado com `COUNT`/`SUM CASE` no SQLite, respeitando expiração, graça, estado de empresa e suspensão | Comparação independente de 300 combinações de estado/data, mais testes de limites e paginação |
| SEC-07 | `server/platform-team.mjs`: revogação não invalidava convites antigos do destinatário | `revokePlatformAdmin` tentava usar `target.email` sem incluir `email` no SELECT | Incluído `email` e preservada a invalidação dentro da transação | `tests/platform-team.test.mjs`: convite pendente do destinatário revogado |
| SEC-08 | `server/team.mjs`: aceite de convite podia confirmar uma conta criada antes de falhar ao consumir o token | Erro retornado **dentro de** `inTransaction` causava COMMIT; teste com trigger `RAISE(IGNORE)` reproduziu conta órfã | Falha de consumo agora lança sentinela para ROLLBACK de toda a transação, com erro amigável fora dela; validade rechecada no UPDATE final | `tests/security-tenant-inviter-revocation.test.mjs`: sem usuário órfão e convite não consumido |
| UI-01 | Botão global `Atualizar dados` não propagava a revisão para o Financeiro | `BillingPage` usava apenas contador interno | `refreshKey` ligado ao contador global e à dependência de carregamento | Regressão Playwright adicionada, **mas falhou no cenário de refresh**; ver bloqueador E2E abaixo |
| UI-02 | `/superadmin/financeiro/` com barra final abria seção diferente | Comparação literal de pathname sem normalização | Remoção de barras finais em `sectionFromLocation`, preservando alias `/superadmin/billing` | Novo teste E2E alcançou a página e seus títulos antes da falha de refresh |
| QA-01 | `tests/persistence-hardening.test.mjs`, `tests/security-remediation.test.mjs` e `tests/stress/recovery-concurrency.test.mjs` esperavam migrações 1–12 | Bancos atuais contêm versões 13 (licenças), 14 (recuperação) e 15 (planos); testes falhavam apenas no deepEqual | Expectativa atualizada para 1–15, sem mascarar verificações de backup, integridade, contagem e restauração | `npm test` passou 203/203; testes isolados de migração 5/5; `test:recovery` passou 4/4 após a correção |

**Correção textual:** no item SEC-08, o vencimento é rechecado no UPDATE final por `Date.now()`; `inTransaction` lança uma exceção privada apenas quando a atualização não afetou exatamente um registro.

## Comandos executados no sandbox Node 24

| Verificação | Evidência observada |
|---|---|
| Hashes de código, testes e configuração | **179/179** coincidentes, depois alterações de 3 testes de migração sincronizadas e individualmente conferidas |
| Testes selecionados de faturamento + equipe | **47/47 PASS** |
| `npm test` após corrigir duas expectativas de migração | **203/203 PASS**, código de saída 0 |
| `node --test tests/persistence-hardening.test.mjs tests/security-remediation.test.mjs` | **5/5 PASS** |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:stress` | **7/7 PASS** |
| `npm run test:recovery` após corrigir terceira expectativa de migração | **4/4 PASS** |
| `npm run lint` | **PASS** (ESLint) |
| `npm run build` | **PASS** (TypeScript + Vite) |
| `CI=true npm run test:e2e` | **53/54 aprovados, 1 falha**; o teste `Financeiro integrates plans and recovery, direct URL and header refresh` expirou esperando uma resposta `/api/admin/billing?` após clicar no refresh global |
| `npm run test:compat`, auditoria npm, CI CircleCI no SHA | **Não executados/comprovados nesta rodada** |

### Bloqueador E2E ainda NÃO resolvido

O novo Playwright test `tests/e2e/superadmin.spec.ts:61` carregou a página Financeiro, confirmou os títulos e o botão `Gerenciar planos`, mas **`page.waitForResponse` atingiu 45 segundos** aguardando um HTTP 200 de `/api/admin/billing?` após o acionamento do botão `Atualizar dados`. As evidências disponíveis não distinguem se o botão ficou indisponível, se não houve nova consulta, se a resposta retornou outro status ou se a expectativa foi excessivamente rígida. Não se deve alterar o teste apenas para fazê-lo passar.

A primeira sessão do sandbox expirou após sua duração máxima antes de inspecionar o trace. A tentativa de criar outra sessão retornou **Vercel 402, cota Hobby de Sandbox esgotada (reset anunciado para 01/12/2026)**. Isso impede reprodução adicional nessa plataforma nesta rodada. Retomar com acesso ao trace ou novo sandbox, registrar requisições/status e corrigir a causa real. Até lá, **não declarar E2E verde**.

### Riscos e pendências além dos bugs acima

- `server/billing-recovery.mjs` ainda materializa todas as linhas de assinaturas elegíveis via `.all()` em `queueRecoveryNotices` e repete a consulta a cada ciclo. Avaliar streaming e plano SQL/indexes sob carga representativa antes de operar com muitos tenants; **não foi corrigido nesta rodada** para evitar mudança de concorrência sem reprodução.
- Cobrança real, webhooks autenticados, conciliação, pagamento confirmado e envio real de lembretes WhatsApp/e-mail **não estão implementados**. A fila local de avisos não prova entrega.
- `Planora Food` e enforcement de cotas operacionais não são parte da entrega comercial; preços de catálogo não podem ser tratados como receita efetivamente recebida.
- Migração de banco histórico com dados representativos + restauração criptografada, HTTPS/Caddy real, Meta WhatsApp real, offsite, auditoria de dependências, pentest e monitoramento precisam de testes operacionais.
- Status do **CircleCI** sobre o SHA final não foi comprovado (conector GitHub não tem acesso aos checks). **A PR #138 permanece em rascunho e a `main` intocada.**

## Critério de saída

A etapa **encontrar → comprovar → corrigir** foi concluída para BILL-01, BILL-02, SEC-07, SEC-08, UI-02 e QA-01 com testes executados. A alteração UI-01 está no código e foi coberta por teste criado, porém a validação E2E falhou e permanece um **NO-GO** específico. A liberação geral é **NO-GO** até E2E verde, CircleCI no SHA final e os gates operacionais relevantes.
