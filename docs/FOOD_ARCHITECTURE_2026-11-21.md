## Complemento: terceira implementação (21/11/2026)

A PR #176 inclui agora um schema v20 de controle de estoque/ingredientes e relatórios operacionais. Fichas técnicas configuradas por produto consomem quantidades inteiras na transação que aceita o pedido; pedidos cancelados ainda Confirmados devolvem o snapshot original, enquanto cancelamentos já em Preparando exigem conferência física e não restauram automaticamente o estoque. Sem ficha técnica, produtos continuam vendáveis e não consomem estoque. O painel do garçom mostra disponibilidade informativa, mas a confirmação online ou a sincronização offline é revalidada no servidor. Relatórios distinguem valores de pedidos de pagamentos informados manualmente, sem concluir lucro/receita real. Detalhes completos e limitações em FOOD_PHASE3_2026-11-21.md. Documentação histórica abaixo retrata etapas anteriores.

## Atualização da etapa 2 (21/11/2026)

A PR #176 recebeu uma implementação subsequente de caixa **manual**, com esquema v19, turnos, pagamentos parciais por mesa/delivery, lançamento de dinheiro/Pix/cartão informados pelo operador, correções auditadas, saldo e diferença de fechamento. O encerramento de mesas agora exige quitação registrada exatamente, não é mais possível encerrar com saldo pendente. Não representa integração com PSP/adquirente, prova de Pix ou emissão fiscal. A confirmação de impressão física incerta ganhou operação acknowledge, evitando reimprimir um papel já produzido. Consulte FOOD_PHASE2_2026-11-21.md; o restante do texto abaixo retrata a etapa 1 e contém limitações históricas já atualizadas nesta seção.

# Planora Food · Fundacao operacional (PR em revisao, 21/11/2026)

## Autorizações e estado

O proprietario pediu explicitamente o inicio do Planora Food neste chat, revogando
a proibicao anterior de construir funcoes operacionais antes de concluir o
Superadmin. Esta branch **nao modifica a main** e nao e uma liberacao de producao.

Implementado nesta primeira fatia vertical:
- Cadastro real de categorias, produtos com preco em centavos e mesas numeradas.
- Abertura de comanda por mesa com nome obrigatorio do cliente, uma comanda
  aberta por mesa e cronometro derivado da hora persistida no servidor.
- Pedido por mesa e entrega com itens e precos capturados no servidor.
- Etapas de preparo e entrega registradas, sem KDS; supervisao via listagem.
- Cargo proprio **courier/entregador** com isolamento por restaurante e painel
  exclusivo das entregas atribuidas.
- Fila transacional de impressao, confirmacao humana de papel, tratamento
  distinto de falhas/incerteza e historico de eventos.
- Painel de proprietario/gerente, garcom mobile iOS-inspired e entregador mobile.
- Modo offline do garcom com IndexedDB, aplicativo-shell em Service Worker,
  comandos ordenados e identificadores idempotentes.

**Nao implementado nesta PR:** PDV financeiro, cartao/PIX, conciliacao, estoque,
insumos, fichas tecnicas, cancelamento fiscal, NF-e/NFC-e/NFS-e,
integracao SEFAZ, transportadora, roteirizacao por GPS, integracao direta com
impressoras USB/rede, gateway, sincronizacao push, cozinha KDS ou operacao
homologada em dispositivos reais. Nao tratar a lista de pedidos como prova de
pagamento, emissao fiscal ou despacho fisico.

## Fonte de verdade e isolamento

Stack preservada: React/Vite/shadcn no cliente e Node/SQLite DatabaseSync/WAL
no servidor. O schema v18 e migrado dentro da transacao de inicializacao.
Os antigos vinculos e convites sao copiados integralmente para tabelas com
o novo cargo courier. As FKs compostas em todos os dados operacionais
garantem o isolamento pelo company_id; o Superadmin **nao** acessa o Food
sem vinculo explicito a empresa.

Todas as mutacoes:
1. Exigem sessao real, origem HTTP exata e corpo JSON.
2. Revalidam usuario ativo, vinculo e cargo dentro de BEGIN IMMEDIATE.
3. Revalidam a licenca e o workspace tecnico do restaurante.
4. Usam chave UUID idempotente e fingerprint do comando (incluindo entidade).
5. Executam os inserts, auditoria e gravação da resposta na mesma transacao.
6. Rejeitam reutilizacao da chave com payload diferente (409).

A interface nunca define o preco de um pedido; usa apenas identificador e
quantidade. O servidor faz snapshot de nome, preco e total no momento do
aceite. Uma impressao corresponde a um pedido aceito, nao a um clique no
aparelho. O cadastro de produtos e a impressao nao geram metricas de receita.

## Matriz de acesso

| Cargo | Visibilidade | Mutacoes |
| --- | --- | --- |
| owner/manager | Food, mesas, catalogo, pedidos, impressao, logs, equipe | Gerenciar menu, mesas, ordens, entregadores, print/retry, fechamento |
| waiter | Mesas, comandas abertas, cardapio e pedidos de mesa | Abrir comanda e confirmar itens, offline com fila e replay |
| courier | Apenas entregas atribuidas para si | Confirmar entrega **somente apos despacho** |
| cashier | Leitura do Food e execucao de impressao via API | Claim, confirmar ou reportar falha de impressao; sem dados fiscais |
| viewer | Sem acesso ao Food | Nenhuma |
| superadmin sem membership | Nenhum dado Food | Nenhuma |

Os convites de courier sao pelo mecanismo de equipe existente. Em producao,
a politica de comprovacao de identidade dos membros comuns continua em vigor:
contas nao verificadas nao sao criadas automaticamente por convites.

## Mesas e comandas

A mesa e numerada por restaurante. O servidor impede duas comandas abertas
na mesma mesa por indice parcial unico. O garcom precisa informar o nome
da pessoa responsavel; a interface marca mesa verde/livre ou vermelho/ocupada
e conta os minutos a partir de opened_at. Ao concluir a selecao de itens,
o garcom precisa revisar um dialogo com nome, numero, itens e total e
marcar explicitamente que conferiu os dados.

Fechar atendimento e um estado **operacional**: apenas owner/manager e
apenas quando pedidos ligados estiverem prontos/cancelados. Nao significa
quitacao, emissao de nota, fiscalizacao ou baixa de caixa.

## Offline: garantia e limites reais

- IndexedDB guarda os comandos localmente e o snapshot minimo do cardapio e
  mesas, **nunca** session cookie, senha, tokens fiscais ou dados de pagamento.
- O Service Worker cacheia apenas shell estatico e /assets/ do mesmo dominio;
  NUNCA /api, /auth ou dados privados. O aplicativo deve ser aberto pelo
  menos uma vez online antes de funcionar apos reiniciar a pagina offline.
- A tela de recuperacao offline e local, valida por no maximo oito horas. Ela
  permite criar **rascunhos**, mas nao confere autoridade: toda sincronizacao
  exige login/novo acesso valido no servidor.
- A fila local armazena IDs de operação UUID e reproduz em ordem. A remocao
  ocorre somente apos HTTP de sucesso e commit da exclusao no IndexedDB.
- Em conflito de mesa, item indisponivel, role revogado ou licenca expirada,
  a fila permanece e a sequencia para; nao ha descarte silencioso.
- Erro de rede apos o servidor confirmar ainda e seguro no replay, porque
  o mesmo ID retorna a resposta persistida, sem nova impressao.
- Pedidos **pendentes locais nao foram recebidos pela cozinha**. A fila nao
  sincroniza sozinha sem acao do operador; nao prometer entregas automaticas.
- Um navegador local nao e um banco criptografado por usuario. Dispositivos
  compartilhados precisam de PIN/sessao do dispositivo, bloqueio de tela,
  politicas de limpeza e teste de uso real. Cache expirado pode estar
  desatualizado e nao prova que a mesa esta livre. Essa protecao local precisa
  de mais revisao antes da homologacao comercial.

## Impressora e garantia operacional

O modelo da impressora ainda e desconhecido. A primeira implementacao e
propositadamente **agnostica do hardware**:
- suporta folha de 58 mm ou 80 mm;
- gera comanda HTML de texto puro com numero, cliente, itens, precos e
  identificacao ostensiva **NAO FISCAL**;
- usa o dialogo de impressao do sistema e driver instalado pelo operador;
- cria job na mesma transacao que confirma o pedido;
- registra claim do operador, numero de tentativa, confirmacao manual
  de papel ou falha, e mantem log por empresa;
- claim expirado vira **uncertain**; nao e reimpresso automaticamente;
- reimpressao de falha/incerteza exige permissao de gerencia e confirmacao
  explicita do risco de duas vias;
- pedido cancelado bloqueia impressao/reimpressao normal.

O navegador nao descobre com confianca universal o modelo nem confirma
fisicamente se o papel saiu. Integracao futura USB/ESC-POS, impressora de
rede, spooler nativo e telemetria requerem o modelo, sistema hospedeiro
e dispositivo real para homologacao. Testar gaveta de papel, desconexao,
sem papel, reconexao, quedas de energia, duplicacao e spooler travado.
**A confirmacao humana nao representa atestado criptografico de impressao.**

## Fiscal: nao confundir comanda com NFC-e

No estado de Sao Paulo, desde 01/01/2026 a NFC-e, modelo 65, e obrigatoria
no varejo paulista em substituicao ao CF-e-SAT, segundo a SEFAZ-SP.
A comanda interna pode ser impressa SEM configuracao fiscal, mas **nunca**
pode receber chave de acesso ficticia, protocolo de autorizacao inventado,
QR Code fiscal falso ou titulo "nota fiscal".

Uma integracao futura precisara de cadastro tributario da empresa, regime
fiscal, CFOP, NCM/CEST quando aplicavel, CST/CSOSN, dados de pagamento,
certificado digital, CSC, homologacao/produçao, sequencia de numeracao,
eventos de cancelamento e tratamento de contingencia conforme UF.
O fluxo de contingencia fiscal e **diferente** da fila offline do garcom e
devera seguir o manual e regras estaduais, com transmissao/autorizações.
Nao emitir NFC-e ficticia nem alegar emissao valida nesta PR.

Fontes: https://portal.fazenda.sp.gov.br/servicos/nfce/ e
https://www.nfe.fazenda.gov.br/portal/ .

## Testes e decisao de release

Cobertura adicionada:
- tests/food-operations.test.mjs (schema v18, isolamento, replay, precos,
  abertura de mesa, print, transicoes e licenca)
- tests/food-http.test.mjs (API real, Origin, sessoes, papéis e idempotencia)

Comandos que ainda precisam rodar em Node 24:
npm ci
npm test
npm run build
npm run lint
npm run test:production
npm run test:e2e:chromium

Depois: restaurar copia de banco v17 real em staging, verificar FK,
backup/restore e deletar empresa de teste; depois testar impressora 58/80 e
cenarios de perda de sinal em aparelhos Android/iPhone reais.

CircleCI esta sem creditos e Vercel Sandbox chegou ao limite de uso;
**nao afirmar testes verdes nem homologacao**. Este trabalho fica em PR
para inspecao, sem merge na main.
