# Plano de homologação em staging: Food, SSE, SQL, impressão e celular

> Issue #68. **Nenhuma medição foi inventada neste documento.** Este checklist é uma especificação de aceite para execução com recursos reais, não um relatório de testes realizados.

## Pré-requisitos obrigatórios

Apenas ambiente de staging isolado, dados sintéticos, PostgreSQL 18 compatível com CI, credenciais segregadas e operador autorizado. Não usar dados de cliente, cookies reais de produção nem impressora produtiva. Registrar data, commit, responsável, hostname do equipamento, versão do navegador, CPU, memória, link e versão do PostgreSQL.

## 1. SSE com 10/32/48/100 conexões

Usar `scripts/benchmark-food-sse.mjs`, ajustando `PLANORA_SSE_BENCH_URL` para um endpoint Food autenticado em staging, `PLANORA_SSE_BENCH_COOKIE` para uma sessão descartável, `PLANORA_SSE_BENCH_CLIENTS` para 10, 32, 48 e 100, `PLANORA_SSE_BENCH_SECONDS` para 30 e `PLANORA_SSE_BENCH_ALLOW_REMOTE=staging-only` quando o host não for localhost.

**Atenção:** o runtime limita por processo e por usuário, portanto **uma única sessão de teste não comprova 100 clientes simultâneos**. Preparar usuários válidos independentes, múltiplos processos e load harness autorizado para validar fanout/pressão de pool; medir conexões admitidas e rejeitadas e não interpretar HTTP 429 esperado como bug. Registrar p50/p95/p99, retentativas, `pg_stat_activity`, `pg_locks`, ocupação do pool e atraso dos eventos entre processos. Um teste com 100 clientes sem distribuição correta de identidades será inconclusivo.

Critérios propostos **a aprovar antes do teste**: nenhum acesso entre filiais ou identidade revogada; nenhuma perda silenciosa de invalidação; sem deadlocks, sem crescimento descontrolado de memória; degradação e recuperação previsíveis sob falha de rede. Limiares de latência precisam ser definidos pelo negócio e validados em hardware-alvo.

## 2. Banco volumoso e consultas de mesas

Usar massa sintética com 100, 1.000 e 10.000 sessões/itens na mesma filial e outras filiais de controle. Medir `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` para listagem real das mesas; conferir índices, scan, locks, cardinalidade e p95 com e sem eventos SSE. **Não** executar `EXPLAIN ANALYZE` com SQL de mutação em produção, pois ele executa o comando. Não criar índice por estimativa sem plano medido.

## 3. Impressora ESC/POS real

Testar modelos 58 mm e 80 mm identificados, com `scripts/planora-print-agent.mjs`, cabo/rede LAN e fila real. Demonstrar: impressão de múltiplos itens/acentos, corte, papel vazio, desligamento durante escrita, timeout TCP, agente reiniciado, reinício de PC, pedido repetido, tentativa ambígua e reimpressão somente com aprovação humana. Envio ao socket **não** prova que papel saiu. Preservar evidência impressa ou fotografia autorizada, sem dados pessoais.

## 4. Mobile e operação simultânea

Executar em aparelhos Android Chrome e iOS Safari, com orientação vertical, teclado aberto e modos de acessibilidade. Exercitar: duas pessoas editando a mesma mesa, troca de filial, internet intermitente, tela em segundo plano, retorno após suspensão, sessão revogada de outro aparelho, pedido/caixa/PDV/delivery/reserva duplicados e toque de 44 px. Registrar bugs, versões e passos reproduzíveis.

## 5. Critério de liberação

Bloquear piloto até cada cenário ter resultado, evidência, operador, revisor e data. Só dizer `homologado` quando os dados de hardware, carga e segurança forem realmente medidos e assinados pelo responsável técnico. A CI cobre contratos e simulações, não substitui esta validação.

## Contas independentes para o teste SSE

Para medir dezenas de usuários sem exceder artificialmente o limite de seis SSE por usuário, a versão do benchmark do PR #71 aceita `PLANORA_SSE_BENCH_COOKIES_FILE=/caminho/absoluto/cookies.json` no lugar de `PLANORA_SSE_BENCH_COOKIE`. O arquivo é um array JSON de strings de cabeçalho Cookie, uma por sessão de teste, com permissão `0600` e proprietário do processo; o script recusa links simbólicos, permissões abertas e valores repetidos. Não guardar esse arquivo no Git ou em artefatos do CI, nem incluir tokens de cliente real. As conexões são distribuídas circularmente entre as credenciais fornecidas; usar **identidades de usuário distintas**, não apenas múltiplas sessões da mesma pessoa, para medir limites por usuário. O relatório contém somente agregados.

Esse recurso **não remove** o limite de conexões por filial por processo. Para 48/100 clientes, distribuir requisições entre instâncias controladas em staging e comparar limites de aceite com a arquitetura efetiva. Dados de benchmark real continuam pendentes.
