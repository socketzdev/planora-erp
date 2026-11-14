# Planora Food: eventos SSE autenticados para mobile

## Fluxo

O backend mantém uma tabela durável de eventos leves `food_branch_event` com sequência ordenada por commit por filial (migração 0083). Um bloqueio consultivo transacional é obtido antes da atribuição da sequência. Isso impede que uma transação atrasada seja ignorada pelo cursor SSE, ao custo de possível contenção entre gravações da mesma filial. Gatilhos de mesas, sessões, comandas, produtos, entregas e mudanças administrativas de equipe escrevem uma linha **na mesma transação** do evento de negócio.

O navegador conectado abre **GET /api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/events** via `EventSource`, usando cookie de sessão existente. Cada evento é somente `invalidate` e cursor `id`; nunca leva nomes de clientes, itens, valores financeiros, tokens ou endereços. O navegador reconsulta a API REST protegida para obter o novo snapshot.

O handler valida sessão, escopo da empresa/filial e papel no início e a cada ciclo. Garçons recebem apenas invalidações de atendimento, impressões e catálogo, nunca notificações financeiras. A revogação de acesso fecha o stream. Há replay limitado a 150 linhas por ciclo, Last-Event-ID, heartbeat, proteção contra buffers cheios, limite de 48 streams por processo (máximo de 6 por usuário e 32 por filial), bloqueio de escopo cruzado e resposta sem cache.

## Operação mobile

A tela **Mesas** usa SSE enquanto a aba está visível e a rede está ativa. Quando desconectada, aplica reconexão com backoff/jitter e polling de segurança a cada 20 segundos. Ao voltar do background, reconsulta e restabelece o stream.

A interface mostra o estado de sincronização, e os atendimentos já existentes usam os mesmos endpoints, papéis e limitações do backend. **Offline não é modo de vendas autônomo:** quando estiver sem rede, nenhum pedido ou pagamento é considerado salvo. Não existe aplicativo nativo Expo nesta entrega.

## Desempenho e proxy

O processo da API consulta seu banco a cada ~2,4s por conexão SSE. O cliente evita polling de 3,5 segundos quando conectado; sistemas com alto número de usuários exigirão migrar para fanout via LISTEN/NOTIFY ou barramento dedicado, limite por filial e instrumentação de P95.

No proxy reverso, desabilite o buffering do endpoint de eventos, permita conexões longas e não faça cache. Em Nginx, configure `proxy_buffering off` para essa rota, mantenha timeout de leitura acima de 30s e nunca permita acesso direto à API fora do proxy. O endpoint retorna `X-Accel-Buffering: no`.

A migração **0084** autoriza o worker restrito `planora_worker` a remover somente eventos SSE antigos, em lotes de 1.000 (até quatro por ciclo). O padrão é reter **15 dias**, verificando a cada hora. `FOOD_EVENT_RETENTION_DAYS` aceita 15–90 e `FOOD_EVENT_PRUNE_INTERVAL_MS` aceita 15 minutos–24 horas. A função SQL proíbe remoção dos últimos 14 dias e a API web não recebe `DELETE`. A limpeza depende de o worker estar ativo: monitore sua saúde e o crescimento do outbox; após uma desconexão superior à retenção, recarregue o snapshot REST.

## Critérios antes de produção

Testar um garçom com duas filiais, alterações simultâneas, revogação durante conexão, múltiplos processos, perda de rede e retomada, Safari/iOS e Chrome/Android reais, proxy/timeout, consumo de bateria, 100+ clientes, cache e P95. CI verde não equivale a teste de carga nem homologação móvel real.

A migração 0083 complementa `0082_food_branch_events` sem alterar o formato do SSE. Monitorar `pg_locks`, deadlocks e tempo de commit após a atualização; não executar migração fora de janela controlada. A aplicação também relê o snapshot periodicamente quando SSE está conectado para recuperar falhas de rede.

## Benchmark reproduzível de conexões e recuperação

Em homologação/local, utilize o script `node scripts/benchmark-food-sse.mjs` com `PLANORA_SSE_BENCH_URL` (endpoint absoluto de eventos), `PLANORA_SSE_BENCH_COOKIE` (cookie de um usuário de teste), `PLANORA_SSE_BENCH_CLIENTS` (1..120) e `PLANORA_SSE_BENCH_SECONDS` (2..120). O script não grava cookies em logs, mede tempo para o evento ready, rejeições HTTP e invalidações recebidas. Ele não emite requisições de escrita. Para host remoto exige `PLANORA_SSE_BENCH_ALLOW_REMOTE=staging-only` e apenas credenciais de homologação. Não usar em produção.

Critérios de liberação: avaliar P95 de abertura, saturação do pool, impacto sobre operações de mesa, comportamento na conexão 49+ (limite por processo) e capacidade de reconexão após interrupção. Não há orçamento de P95 comprovado no repositório; fixar após medir no ambiente real.
