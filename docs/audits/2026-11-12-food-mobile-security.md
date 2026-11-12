# Auditoria Planora Food — mobile, garçom, segurança, impressão (12 nov. 2026)

## Escopo

Revisão de código do frontend React/Vite, API NestJS/Express, funções PostgreSQL e testes da operação Food. Esta auditoria **não** é teste de penetração independente, ensaio com impressora física ou homologação visual em dispositivo real.

### Áreas revisadas

- Funções de atendimento, cadastro e atribuição de garçom (`0065`, `0066`);
- APIs de mesa, sessão, pedidos, entrega, fechamento, PDV, estoque e relatórios;
- Guardas de sessão, tenant, empresa e filial, RLS, execução de funções SECURITY DEFINER;
- Navegação do garçom, modal de mesa, prévia da comanda, atualização de mesas e histórico;
- Suítes unitárias e integração PostgreSQL executadas no GitHub Actions.

## Correções implementadas

| Área | Problema | Correção | Evidência de teste |
| --- | --- | --- | --- |
| Isolamento SQL do garçom | A API bloqueava ações KDS/cancelamento, mas a função SQL de avanço não distinguia o papel. | `0066_food_waiter_action_guard.sql` nega `preparing`, `ready` e `cancelled` ao garçom diretamente no PostgreSQL. | Chamada SQL real com contexto de garçom; também testes HTTP de proibição e entrega direta. |
| SQL financeiro e permissões legadas | Funções de caixa, taxa e serviço verificavam a trava genérica de atendimento, que passou a aceitar garçons. | `0067_food_waiter_financial_guard.sql` introduz guarda de operação financeira para gerentes e nega `food_lock_service_manage` a quem tenha papel explícito de garçom, mesmo com permissão antiga. | Teste de integração com chamada SQL direta a fechamento, taxa, isenção e POS sob contexto de garçom, simulando permissão `manage` legada. |
| Polling de mesas | Intervalo fixo poderia cancelar requisições lentas repetidamente; consultava filiais em todo ciclo. | Não iniciar poll simultâneo; cache de filiais por empresa durante 60 s; pausar em segundo plano/offline; backoff após falha; parar repetição após rejeição de autorização. | CI build, TS e integração de endpoints; confirmar em rede lenta real. |
| Duplicidade de pedidos impressos | Reimprimir a comanda toda após cada envio induz duplicidade de preparação. | Emissão automática mostra somente o lote de IDs que o servidor confirmou, se a contagem coincidir. Reimpressão completa manual é explicitamente identificada; estado concorrente desconhecido resulta em aviso de revisão. | `food-ticket-batch.test.mjs` cobre itens enviados, antigos, cancelados, rascunhos, duplicatas e colisões concorrentes. |
| Foco da prévia | Função `onClose` recriada nas atualizações rearmava o efeito de foco; trap não incluía botão de fechar. | Armazenar callback atualizado em ref e incluir todos os botões visíveis do diálogo no ciclo de Tab. | Typecheck e revisão do handler; falta teste visual de teclado em navegador. |
| Histórico ilimitado | `getFoodSession` enviava todos os eventos a cada consulta. | Limite de 200 últimos, consulta por índice e sinalização `eventsTruncated` ao operador. Nenhuma exclusão de eventos. | Integração insere 215 eventos extras e confirma tamanho, indicador e ordenação. |
| Botões fictícios | Ícones de notificações e ajuda apontavam apenas para mensagens “em desenvolvimento”. | Removidos do topo até existir funcionalidade real. | Build e lint. |
| UX mobile | Modal e cards com áreas de toque/legibilidade inconsistentes no garçom. | Overrides responsivos de 320–700 px, cards por status, textos do total, sheet com safe-area, prévia térmica com ações persistentes e `prefers-reduced-motion`. | CSS responsivo no repositório; QA visual manual ainda obrigatório. |

## Riscos ainda abertos

### Alta prioridade

1. **Impressão física não auditada.** A API e a UI não recebem confirmação de spool/saída da impressora. A execução depende do driver e do diálogo do navegador. Não habilitar impressão silenciosa automática, cobrança da comanda ou estado “impresso” sem um agente local ESC/POS identificado, fila transacional, retries idempotentes e confirmação de entrega física.
2. **Pagamento não conciliado.** Métodos Pix/cartão/dinheiro no Food são registros operacionais; não representam confirmação de adquirente/gateway. Não vender como recebimento automático até integrar provedor confiável, webhooks assinados, reconciliação e regras fiscais.
3. **Atualização quase em tempo real, não push.** Os pedidos e mesas são consultados por polling; testes de rede lenta e disponibilidade multi-terminal são necessários. Uma futura versão com SSE/WebSocket precisará autenticação por mensagem/canal, escopo tenant-filial, revalidação ao revogar papel, limites de clientes, backpressure e reconexão.

### Média prioridade

4. **Código legado de KDS ainda existe.** A navegação operacional não mostra KDS e garçom não acessa esse endpoint; a rota histórica para gestores permanece por compatibilidade. Deprecar em uma migração/versão específica, com inventário de consumidores e testes.
5. **Envio confirmado não equivale a impressão.** Lotes novos são reconhecidos por IDs previamente conhecidos; havendo confirmação concorrente, a UI exige revisão manual. Fila física de comandas ainda deve ser persistida no servidor em futura evolução.
6. **Métricas e listagens.** A escala depende de volume de mesas/usuários e do banco. Monitorar latência P95 de `/food/tables`, `/session` e `/products`, número de consultas por operador, saturação de pool e eventuais respostas 503.
7. **Sem QA visual com screenshots.** Validar 320, 375, 430, 768, 1024 e 1440 px em iOS Safari, Android Chrome e desktop com teclado; confirmar zoom 200%, textos longos, teclado virtual e gestos de rolagem do sheet.

## Testes exigidos para homologação

- **Segurança:** garçom apenas com escopo atribuído; revogação de papel durante sessão; ataques cross-tenant/cross-branch; chamadas SQL diretas e HTTP; sem acesso a PDV, caixa, CRM, estoque, financeiro ou KDS; confirmação de RLS.
- **Concorrência:** dois garçons abrindo a mesma mesa; envios simultâneos de itens; indisponibilidade após gravação; reenvio de chave idempotente; transferência de mesa no meio do atendimento; cancelamento e fechamento concorrentes.
- **Impressão:** 58/80 mm conforme modelo, Português/acento, muitos itens e observações, falta de papel, impressora desconectada, reimpressão, multi-terminal, falha de rede antes/depois da confirmação.
- **Mobile:** 320–430 px, landscape, zoom, teclado virtual, área segura em celulares com gestos, foco e leitor de tela, redução de movimento.
- **Operação:** perfis gerente/garçom em contas separadas, jornada de pedido-emitir-empreparar-entregar-pedir conta-fechar por gestor, troca de filial e revogação de acesso.

## Política de deploy

Aplicar migração `0066` antes do código que depende dela. Inspecionar o CI de todas as etapas; manter PRs de segurança isolados; não ativar impressão silenciosa nem pagamentos reais sem integração testada. Testes automatizados verdes não substituem um teste presencial de impressão.
