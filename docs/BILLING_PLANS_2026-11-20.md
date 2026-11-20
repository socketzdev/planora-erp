# Planora | Pesquisa competitiva e módulo de planos/assinaturas

**Data:** 20/11/2026. **Estado:** desenvolvimento na branch `feat/superadmin-subscriptions-pricing-20261120`; **não publicado** e sem faturamento online habilitado.

## Pesquisa de preços brasileiros

Fontes de fornecedores consultadas nesta data; os valores podem mudar e podem se referir a periodicidades/escopos diferentes:

| Fornecedor | Valores divulgados | Condição/escopo | Fonte |
|---|---:|---|---|
| Consumer PDV | R$ 59,90 / 179,90 / 269,90 ao mês | Mensalidades equivalentes na contratação anual | https://loja.consumer.com.br/ |
| Goomer | R$ 99,90 / 184,90 / 299,90 ao mês | Valores citados para combinações de produtos de pedidos/cardápio; conferir renovação e itens incluídos | https://goomer.com.br/planos |
| Saipos | A partir de R$ 240,79 ao mês | Gestão de restaurante; preço pode variar por proposta e módulos | https://saipos.com/planos-e-precos |
| Anota AI | R$ 99,99 / 199,99 / 299,99 ao mês | Faixas até 150, 151–250 e acima de 250 pedidos; condição anual separada | https://anota.ai/blog/precos-e-planos/ |
| Foody Delivery | A partir de R$ 129,46 ao mês | Equivalente do anual para operações delivery/frota | https://foodydelivery.com/plans/ |

**Não são produtos equivalentes em todos os recursos:** cardápio digital, roteirização/delivery, ERP, PDV e emissão fiscal têm escopos distintos. Uma média simples das três faixas do Consumer = (59,90 + 179,90 + 269,90)/3 = **R$ 169,90**; de 99,90 + 184,90 + 299,90 da Goomer = **R$ 194,90**. O estudo é uma referência de posicionamento, não uma análise universal de cada concorrente do Brasil.

## Preços Planora recomendados e catálogo inicial

| Plano | Mensal | Anual à vista (10x mensal) | Equivalente mês no anual | Usuários / terminais | Público |
|---|---:|---:|---:|---|---|
| **Core** | R$ 79,90 | R$ 799,00 | R$ 66,58 | 4 / 1 | Restaurante pequeno |
| **Pro** | R$ 149,90 | R$ 1.499,00 | R$ 124,92 | 15 / 3 | Estabelecimento em crescimento |
| **Prime** | R$ 249,90 | R$ 2.499,00 | R$ 208,25 | 40 / 8 | Operação de maior porte |

É uma **proposta comercial**, não preço validado em teste de mercado. Trial único de **14 dias**, sem cartão exigido para ativação administrativa. Cortesia de **30 dias** concedida exclusivamente por proprietário da plataforma. Sem comissão por pedido no núcleo planejado, mas custos de fornecedores/gateways externos podem existir.

- Core: base planejada de mesas, comandas, PDV, emissão de comandas, equipe e relatórios básicos.
- Pro: tudo do Core, CRM, estoque, automação de rotina, relatórios gerenciais, mais terminais e suporte prioritário.
- Prime: tudo do Pro, automação e análises avançadas, integrações disponibilizadas e suporte diferenciado. Não prometer IA ilimitada, integrações fiscais ou iFood sem contratos, implementação e custo medidos.

**Regra de honestidade:** o Food operacional ainda não foi desenvolvido; limites de usuários, terminais e recursos acima são **configuração de catálogo**, não quota atualmente imposta às futuras APIs Food. O código do Superadmin não cria telas de pedidos, PDV ou comandas.

## Cenários financeiros: margem de contribuição, NÃO lucro líquido garantido

Hipóteses, a serem substituídas pelos custos reais: taxas de pagamento = **4% da receita mensal**; custo variável mensal por cliente = **R$ 20,00 (Core), R$ 35,00 (Pro), R$ 60,00 (Prime)**. Fórmula: contribuição por cliente = mensalidade × (1 − 0,04) − custo variável.

| Plano | Receita/mês | Taxa 4% | Custo variável | Contribuição | % |
|---|---:|---:|---:|---:|---:|
| Core | R$ 79,90 | R$ 3,20 | R$ 20,00 | **R$ 56,70** | 71,0% |
| Pro | R$ 149,90 | R$ 6,00 | R$ 35,00 | **R$ 108,90** | 72,6% |
| Prime | R$ 249,90 | R$ 10,00 | R$ 60,00 | **R$ 179,90** | 72,0% |

Exemplo de ponto de equilíbrio com custos fixos hipotéticos de R$ 800/mês: 15 Core, 8 Pro ou 5 Prime, antes de impostos, CAC, marketing, suporte adicional, pró-labore e encargos. A margem do anual diminui se as mesmas despesas variáveis forem mantidas, pois ele equivale a 10 pagamentos para 12 meses de prestação; revisar após conhecer unit economics reais.

## Arquitetura efetivamente implementada nesta branch

- `server/subscriptions.mjs`: catálogo, entitlement temporal (`accessForCompany`), trial único, cortesia, cancelamento, expiração e visão administrativa. Cálculos monetários em centavos inteiros.
- `server/db.mjs`: migração **v13**, com `billing_subscriptions`, `billing_events`, `billing_actions` e `billing_invoices` (ledger preparado, sem linha inventada).
- `server/app.mjs`: GET de resumo e POST protegido de mutação. A autorização de proprietário, MFA em produção e a sessão são revalidadas dentro da transação. Origin estrita, validação de corpo, UUID de idempotência, eventos auditáveis.
- `src/components/superadmin/billing-page.tsx` e navegação: interface em shadcn/ui, fundo branco, acentos verdes; ações manuais somente para proprietário, com confirmação e sem fatura falsa.
- Worker de expiração a cada minuto mais validação temporal **no momento de consultar acesso**, evitando estender licença se o agendador falhar. Não apaga registros da empresa; não equipara suspensão comercial a `companies.status=inactive`.
- Proteção das futuras APIs de Food: **deverão usar `accessForCompany` dentro das próprias transações de mutação**. Essa integração ainda não é possível porque as APIs operacionais não existem.

## Cobrança automática real: integração externa ainda PENDENTE

A API de Assinaturas do Mercado Pago aceita cobrança recorrente e gera parcelas automaticamente: https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/overview

A execução financeira requer:
1. Conta verificada, credenciais privadas de provedor, política de taxas, dados fiscais e identificação legítima do pagador.
2. Criação de assinatura real com consentimento do pagador; planos mensais e anuais precisam de configuração de recorrência independente e reconciliação de valores.
3. Webhook com assinatura verificada, idempotência por identificador de evento e consulta autenticada ao provedor para confirmar status/valor, **sem confiar apenas em JSON enviado à API**.
4. Só pagamentos confirmados aumentam MRR/ledger; atrasos geram janela de cortesia configurada e suspensão reversível; recebimento confiável reativa a licença. Cancelamento deve refletir no provedor e no Planora, evitando cobrança órfã.
5. Testar Sandbox do gateway, 3DS/cartão, duplicidades, webhook fora de ordem, replay, perda de rede, renovação, reembolso, estorno, divergência de preços e assinatura cancelada.
6. Testar regras LGPD, termos e consentimento antes de cobrar qualquer restaurante.

**Não está conectado:** nenhuma credencial real ou webhook de pagamentos. A central mostra `paymentsConfigured=false` e `paidMrrCents=0` em vez de fabricar números. O controle manual de licenças não é cobrança automática.

## QA e condições de merge

- Testes adversariais de serviço `tests/billing.test.mjs` (11 casos) executados em sandbox Node24, todos verdes.
- Testes HTTP `tests/billing-http.test.mjs` (4 casos), incluindo auth, RBAC, Origin e sessão revogada, todos verdes.
- Validação do frontend/build completo e CircleCI no SHA final, testes com gateway real, E2E e migração em cópia legada são pendências, não conclusões.
- Esta branch está empilhada sobre a branch da auditoria de segurança da PR #136, que **continua em revisão**. Não mesclar sem CircleCI oficial no SHA exato e revisão humana de riscos comerciais.

## Skills consultadas

- Installed `vercel/react-best-practices`, `vercel/create-a-backend`, `vercel/marketplace`, `data/product-business-analysis`; docs oficiais do shadcn `https://ui.shadcn.com/docs/skills`.
- Respeitar stack existente (Vite + React + Tailwind + shadcn + Node/SQLite), separar domínio financeiro de `companies.status`, testar controles de acesso e usar idempotência. Os fluxos de instalação do **Vercel Marketplace** não devem ser usados para trocar arbitrariamente a arquitetura self-hosted do Planora; gateway escolhido precisa ser configurado pelo operador, sem segredo no Git.
