# ADR 006 — atendimento de mesas com comanda digital e sem pagamento homolgado

**Estado:** implementado e verificado em 05/11/2026. Complementa a ADR 004 (não liberar operação sensível sem verificação real).

Decisões:

- Uma mesa tem no máximo **uma sessão de atendimento ativa** (`food_table_session`, índice único por mesa nos estados abertos). A abertura, os envios e as transições só ocorrem nas funções do banco com escopo, permissão de unidade e auditoria; o estado da mesa nunca é enviado pelo navegador.
- A comanda é o vínculo sessão→itens (`food_session_item`), com preços e nomes **congelados no momento da inclusão** e estados explícitos (rascunho, enviado, em preparo, pronto, entregue, cancelado). Rascunhos bloqueiam a solicitação de conta no servidor — a interface espelha a regra, mas a garantia está no banco.
- A cozinha vê apenas a fila (`sent`/`preparing`/`ready`) e avança estágios; a entrega é confirmada na mesa. A notificação de "item pronto" é exibida na própria fila da cozinha; ainda não há push.
- Contadores e telas de serviço leem o banco (totais por comanda, mesas ocupadas, cozinha); **nenhuma métrica operacional é inventada**. O que ainda não existe exibe "—" ou o texto honesto de indisponibilidade.
- **Não existe fechamento/pagamento** nesta etapa, e nenhum será liberado sem homologação real de cobrança. "Solicitar conta" apenas registra a solicitação, bloqueia novos itens e marca a mesa como aguardando caixa. Não há Pix de teste aceito como pagamento.
- Atualização frequente por "poll silencioso": as telas rebuscam dados em segundo plano sem desmontar a view nem exibir "Carregando…"; o usuário só vê telas de carregamento na primeira carga ou ao pedir "Tentar novamente".
- O desenho do salão segue o modelo aprovado (grade → bottom sheet em mobile; modal centralizado em desktop) com as mesmas regras em ambos; as ações sensíveis (fechamento de conta) pedem confirmação em duas etapas com limites visíveis.

Alternativas avaliadas:

- Estado no front (localStorage): rejeitado — quebraria a fonte da verdade e a segurança.
- SSE/WebSocket agora: sem infraestrutura no repositório e sem necessidade comprovada; o poll de 5 s atende e é substituível depois sem migrar dados.
- Fechar comanda "registrador de caixa manual sem pagamento": rejeitado — liberaria mesa sem cobrança real e violaria a ADR 004 e a regra de não inventar pagamentos.

Consequências: o restaurante consegue operar o salão (abrir → atender → cozinha → conta) de ponta a ponta com dados reais e trilha. Caixa, pagamentos, comprovante, reservas, agrupamento e transferência permanecem por implementar e dependem de decisão de produto e, no caso de pagamentos, de fornecedor e homologação. A permissão única de unidade cobre a operação até a separação garçom/caixa/gerente ser decidida e implementada.
