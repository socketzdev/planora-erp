# Auditoria sistemática do Planora | 14/11/2026

> **Escopo e limite:** leitura estática e cruzada da árvore do PR #69 sobre o PR #65, inspeção dos arquivos TS críticos da API, superfícies web TSX/MJS, migrações 0000–0089, 35 CSS, 9 scripts e inventário de 82 arquivos de teste. Não é uma afirmação de leitura humana literal de todas as linhas dos 518 arquivos, pen test ou homologação operacional.

**Referências:** [PR #65](https://github.com/socketzdev/planora-erp/pull/65) e [PR #69](https://github.com/socketzdev/planora-erp/pull/69). O PR #69 continua *draft*, não publicado em `main`. A versão `2d1a3e9` passou duas execuções completas do CI ([run 43557753973](https://github.com/socketzdev/planora-erp/actions/runs/43557753973), [run 43557750766](https://github.com/socketzdev/planora-erp/actions/runs/43557750766)).

## Resultados reproduzidos e corrigidos (ordem de risco)

| ID | Severidade | Arquivos fundamentais | Problema e correção |
|---|---|---|---|
| P0-01 | Crítica/Alta | `auth/auth.ts`, `main.ts`, `identity-database.ts`, SQL `0086`–`0089` | Separação de pool Better Auth/convites (`planora_identity`) do runtime Food; negação de DML de identidade, leitura de segredos TOTP e tokens de sessão; função restrita de validação/trava. |
| P0-02 | Alta | `auth/tenant-context.ts`, `integration/admin-tenant-mfa.test.mjs` | `FOR SHARE` exigia privilégio de escrita que já havia sido revogado; consulta restrita mantém o bloqueio e os testes de corrida usam writer real com transação/rollback. |
| P0-03 | Alta | `FoodMesasPage.tsx`, `food-pending-add.mjs` | Replay durável após resposta perdida evita pedido duplicado por novo UUID. |
| P0-04 | Alta | `0083_food_branch_event_commit_order.sql`, `realtime-events.ts` | Cursor de SSE não ignora evento que confirma após outro com sequência posterior. |
| P0-05 | Alta | `FoodMesasPage.tsx`, `useFoodRealtime.ts` | Atualizações coalescidas e limpeza de estado em revogação de acesso; outras telas financeiras/operacionais também invalidam snapshots. |
| P1-01 | Alta | `FoodPartialReceiptsPanel.tsx` | Reuso durável da chave de recebimento parcial manual após recarga. |
| P1-02 | Alta | `FoodEstoquePage.tsx` | Cadastro e ajuste de estoque preservam chave de operação incerta (`stock-create`/`stock-adjust`). |
| P1-03 | Alta | `FoodPosPage.tsx` | Venda de balcão preserva e restaura carrinho, forma e chave de idempotência após reload. |
| P1-04 | Alta | `FoodCashShiftsPanel.tsx` | Abertura de turno e movimento de caixa preservam chave e permitem recuperação. |
| P1-05 | Alta | `FoodDeliveryPage.tsx`, `FoodReservationsPage.tsx`, `food-pending-fingerprint.mjs` | Chave de retry associada a SHA-256 do payload; não armazena nome/telefone/endereço do cliente no registro local. |
| P1-06 | Média/Alta | `0084`/`0085`, `provisioning/worker.ts` | Worker poda outbox SSE antigo em lotes, com privilégio restrito e janela mínima protegida. |
| P1-07 | Média/Alta | `realtime-events.ts` | Limites por processo/usuário/filial para evitar monopólio da capacidade SSE. |
| P1-08 | Média | `auth/invite-cli.ts` | Convites administrativos passam pelo pool de identidade em vez do papel runtime sem permissão. |
| P2-01 | Média | `scripts/benchmark-food-sse.mjs`, teste | Parser de `event: ready`/`invalidate` robusto a chunks fragmentados, sem depender de uma única leitura; limite de abertura da conexão. |
| P2-02 | Média | CSS POS/Food/Plataforma e `mobile-touch-targets.test.mjs` | Alvos de toque principais passam a ter 44px em apontadores coarse, sem ampliar o desktop. |

## Matriz de revisão por módulo

| Área | Superfícies examinadas | Evidência e dependências |
|---|---|---|
| Autenticação/segurança | `apps/api/src/auth/*`, `main.ts`, migrações de identidade e MFA | Role split, validação de origem e sessão, limites HTTP; teste com PostgreSQL 18.6. MFA recovery externo permanece aberto. |
| Superadmin e empresa | `apps/api/src/platform/*`, `apps/web/src/Platform*.tsx`, SQL 0023–0048/0062–0064 | Provas administrativas assinadas e fluxos manuais; auditoria fora do banco ainda não homologada. |
| Mesas, cozinha, atendimento | `food/session-*`, `food/tables.ts`, `FoodMesasPage.tsx`, `FoodKitchenPage.tsx` | Idempotência, concorrência, status, autorização por filial, SSE. |
| PDV/financeiro/caixa | `food/pos.ts`, `food/cash-shifts.ts`, `food/partial-receipts.ts`, painéis web | Cálculo em centavos, recebimentos manuais, tentativa persistente. Sem conciliação bancária. |
| Estoque, ficha, CRM | `food/stock.ts`, `recipes.ts`, `customers.ts`, painéis web | Ajustes por motivo, saldo, reserva de estoque e controles de empresa. |
| Delivery e reservas | `food/delivery.ts`, `reservations.ts`, componentes web, CSS | Estado de pedidos, agenda, prevenção de duplicidade por chave de tentativa; testes reais pendentes. |
| Impressão térmica | `scripts/planora-print-agent.mjs`, `planora-escpos.mjs`, `food/print-*` | Envio ao socket e tentativa durável, não prova impressão física. |
| Planora AI | `apps/api/src/ai/*`, páginas web e API Gemini | Somente leitura, cota e revalidação de permissão; fornecedor real e privacidade contratual não verificados. |
| Infra e UI | scripts de backup/restore, benchmark SSE, CSS e CI | Backup/restauração isolados e orçamento gzip testados; hardware, offsite e P95 reais não. |

## Segurança SQL: o que a inspeção demonstra

Todos os arquivos de migração numerados entre 0000 e 0089 foram buscados por declarações de funções `SECURITY DEFINER` sem `SET search_path`; o padrão examinado não encontrou função com essa omissão. Essa verificação **não** assegura controle de privilégios, ausência de SQL dinâmico perigoso, RLS imune a SQL arbitrário, nem correção da ordem de travas. A divisão de privilégios precisa de revisor independente antes de implantar.

## Evidência CI e limites

**Versão `61456bf`:** 320 testes da web, 55 da API e 25 de integração, total 400 sem falhas. Builds, lint, typecheck, auditoria de dependências high, orçamento gzip e backup/restore isolado também passaram.

**Versão `2d1a3e9`:** duas execuções verdes após a correção da simulação de streaming fragmentado. Commits intermediários falharam, foram investigados e reparados, não omitidos.

**Não comprovado/pendente:** [#66](https://github.com/socketzdev/planora-erp/issues/66) revisão independente de credenciais/funções e rollout de produção; [#67](https://github.com/socketzdev/planora-erp/issues/67) recuperação de MFA e auditoria externa; [#68](https://github.com/socketzdev/planora-erp/issues/68) testes físicos de impressora 58/80mm, Android/iOS e carga 10/32/48/100 SSE. Também permanecem o risco de forjar GUCs de RLS sob credencial runtime comprometida, a necessidade de EXPLAIN real de consultas de mesas, coordenação entre abas/dispositivos de chaves locais e tipagem de implementações `.mjs` com `.d.mts` manuais.

**Produto:** caixa/pagamentos e contratos continuam manuais. Sem Asaas, gateway, KDS ou emissão fiscal automatizada neste escopo. App nativo Expo não foi implementado.

## Condições para liberação

1. Manter PR #69 em rascunho, sem merge prematuro; sua base é a branch do PR #65.
2. Exigir CI completo da HEAD e revisão técnica de todas as migrações 0083–0089, inclusive SECURITY DEFINER, grants e deadlocks.
3. Aplicar migrações somente em janela de manutenção com backup/restauração verificados e rollback por avanço controlado.
4. Medir desempenho com carga representativa, testar impressora real, rede móvel e acessibilidade física, e guardar logs sem segredos.
5. Executar validação externa de controle MFA, identidade, auditoria append-only e obrigação fiscal antes de declarar produto pronto para produção.

**Conclusão:** bugs confirmados foram corrigidos com testes; ainda não há evidência para declarar que o software está 100% livre de falhas ou homologado em ambiente real.
