# Planora Food: eventos SSE autenticados para mobile

## Fluxo

O backend mantém uma tabela durável de eventos leves `food_branch_event` com sequência monotônica. Gatilhos de mesas, sessões, comandas, produtos, entregas e mudanças administrativas de equipe escrevem uma linha **na mesma transação** do evento de negócio.

O navegador conectado abre **GET /api/tenant-contexts/:tenantId/companies/:companyId/branches/:branchId/food/events** via `EventSource`, usando cookie de sessão existente. Cada evento é somente `invalidate` e cursor `id`; nunca leva nomes de clientes, itens, valores financeiros, tokens ou endereços. O navegador reconsulta a API REST protegida para obter o novo snapshot.

O handler valida sessão, escopo da empresa/filial e papel no início e a cada ciclo. Garçons recebem apenas invalidações de atendimento, impressões e catálogo, nunca notificações financeiras. A revogação de acesso fecha o stream. Há replay limitado a 150 linhas por ciclo, Last-Event-ID, heartbeat, proteção contra buffers cheios, limite de 48 streams por processo, bloqueio de escopo cruzado e resposta sem cache.

## Operação mobile

A tela **Mesas** usa SSE enquanto a aba está visível e a rede está ativa. Quando desconectada, aplica reconexão com backoff/jitter e polling de segurança a cada 20 segundos. Ao voltar do background, reconsulta e restabelece o stream.

A interface mostra o estado de sincronização, e os atendimentos já existentes usam os mesmos endpoints, papéis e limitações do backend. **Offline não é modo de vendas autônomo:** quando estiver sem rede, nenhum pedido ou pagamento é considerado salvo. Não existe aplicativo nativo Expo nesta entrega.

## Desempenho e proxy

O processo da API consulta seu banco a cada ~2,4s por conexão SSE. O cliente evita polling de 3,5 segundos quando conectado; sistemas com alto número de usuários exigirão migrar para fanout via LISTEN/NOTIFY ou barramento dedicado, limite por filial e instrumentação de P95.

No proxy reverso, desabilite o buffering do endpoint de eventos, permita conexões longas e não faça cache. Em Nginx, configure `proxy_buffering off` para essa rota, mantenha timeout de leitura acima de 30s e nunca permita acesso direto à API fora do proxy. O endpoint retorna `X-Accel-Buffering: no`.

O período de retenção dos eventos é **operacional** e deve ser definido com a equipe: a função `food_prune_branch_events(p_before, p_limit)` é restrita a credencial migradora e pode ser executada em tarefa agendada supervisionada. Não dê essa credencial à aplicação web.

## Critérios antes de produção

Testar um garçom com duas filiais, alterações simultâneas, revogação durante conexão, múltiplos processos, perda de rede e retomada, Safari/iOS e Chrome/Android reais, proxy/timeout, consumo de bateria, 100+ clientes, cache e P95. CI verde não equivale a teste de carga nem homologação móvel real.

Na `main`, a migração é `0082_food_branch_events` (após 0081 de pagamentos parciais). A aplicação também relê o snapshot periodicamente quando SSE está conectado para recuperar falhas de rede.
