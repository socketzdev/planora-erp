# Novo fluxo de criação de empresa no Superadmin

**Data:** 20/11/2026. **Branch:** `feat/company-creation-workflow-20261120`. Fonte da implementação: `src/components/superadmin/create-company-dialog.tsx`, `server/admin.mjs`, `server/app.mjs`, `server/billing-plans.mjs` e `src/lib/auth-client.ts`.

## O que mudou

O antigo diálogo de largura ~475px foi substituído por um **Dialog shadcn/Radix quase de página inteira**, com largura máxima de 1120px, altura máxima de 840px/94dvh, cabeçalho e rodapé estáveis, área central rolável e composição responsiva. O estilo é branco, bordas discretas, cards e verde apenas como acento, conforme design system do Planora.

A tela é dividida em seções bem definidas:
1. **Tipo de empresa:** `RadioGroup` shadcn; **Planora Food** é a única opção habilitada atualmente (fundações técnicas existentes); **Planora Serviços**, **Planora Comércio** e **Planora Imóveis** aparecem claramente como *Em breve* e não podem ser provisionadas.
2. **Dados:** nome obrigatório, telefone opcional, validação HTML e validação backend.
3. **Proprietário inicial:** e-mail e WhatsApp internacionais opcionais, mas ambos obrigatórios quando iniciar convite. Convite de uso único segue o fluxo existente; não equivale a envio automático de WhatsApp.
4. **Plano de acesso:** `Select` shadcn preenchido **somente pelo catálogo versionado existente** via `GET /api/admin/billing/plans`. Exibe nome, preço de referência e versão; planos arquivados não são selecionáveis.
5. **Resumo lateral:** produto, nome, plano, responsável e o que será provisionado, sem alegar que mesas, comandas e PDV já estão operacionais.

### Fluxo ao clicar em Criar empresa

O modal grande fecha **imediatamente**, uma janela menor controlada abre com **Criando sua empresa** e spinner enquanto a requisição real estiver pendente. **Sem percentuais fictícios ou temporizadores de sucesso**. Só após resposta HTTP bem-sucedida surge **Concluído!**, com check animado (respeitando redução de movimento), resumo da empresa/avaliação e botão Concluir. Se um convite foi gerado, o link exclusivo aparece **uma única vez** com copiar; em replay não é reemitido, e a UI orienta como revogar/recriar. Falhas exibem erro real, opção de repetir com a **mesma chave de idempotência** e opção de voltar ao formulário.

## Contrato real de produto e licença

- O cadastro ainda cria somente `platform='food'`, um workspace vazio e isolado com `setup_status='ready'`. **Não cria funcionalidades operacionais de Planora Food.** A nova exceção de branding permite apresentar Planora Food **apenas na seleção explícita do novo modal**, conforme o pedido do proprietário.
- `GET /api/admin/billing/plans`: catálogo de planos `Core`, `Pro`, `Prime` (ou versões e nomes atualizados), com autenticação Superadmin, read-only.
- `POST /api/admin/companies`: admite opcionalmente `planCode` validado no catálogo ativo, além dos campos já existentes. O payload com plano **exige `idempotencyKey` UUID**. O fingerprint inclui plano para proibir que um mesmo request key aponte para contratos diferentes.
- Somente um **platform owner** ativo pode atribuir o plano inicial; `server/billing-authorization.mjs` revalida papel/sessão e MFA de produção **dentro da transação**. Administrador pode criar empresa, mas sem ativar plano; viewer continua sem permissão de criar.
- A atribuição do plano inicia automaticamente **14 dias de avaliação técnica**, `billing_subscriptions.status='trialing'`, `source='trial'`, com referência à **versão imutável** do catálogo e `billing_events('subscription.trial_started')`. **Não há checkout, fatura, cobrança, cartão nem renovação automática.** A licença segue a mesma regra de expiração do Financeiro.
- Cadastro, `company_settings`, workspace vazio, convite opcional, licença e evento de assinatura são escritos **na mesma transação SQLite**. Falha em qualquer etapa desfaz tudo, sem empresa criada parcialmente. Chamadas antigas sem `planCode` continuam válidas, sem licença automática.
- `initialTrial` é exposto apenas quando iniciado no novo cadastro, com `planCode,endsAt,status`. Replays idempotentes respondem a empresa existente e nunca recuperam o token de convite de uso único.

## Compatibilidade e QA

- `tests/company-creation-workflow.test.mjs`: catálogo real, auth, role, Origin, planos arquivados/inexistentes, idempotência, convite, rollback atômico, retrocompatibilidade.
- `tests/e2e/company-create-wizard.spec.ts`: dimensões do modal, cards/radios, seleção de plano, transição real in-flight -> sucesso, convite de uso único, viewport móvel.
- `tests/e2e/superadmin.spec.ts`, `tests/companies-ui.test.mjs` e `tests/superadmin-ui.test.mjs` adaptados à nova interação, com a única exceção intencional de branding.
- Gates obrigatórios: `npm ci`, `npm test`, `npm run build`, `npm run lint`, `npm audit --omit=dev --audit-level=high`, `npm run test:e2e` e **CircleCI verde no SHA exato**, além de QA mobile. **Não afirmar execução sem prova.**

## Skills / padrões

Foram consultados diretamente os documentos oficiais de shadcn/ui `skills/shadcn/SKILL.md` e `rules/composition.md`, além da skill `vercel-labs/agent-skills/react-best-practices`. Reutilizados `Dialog`, `Card`, `Field`, `Select`, `Badge`, `Skeleton`, `Progress`, `Separator`, `Button`; acrescentado `RadioGroup` local seguindo a fonte Radix do próprio projeto, sem pacote externo novo.
