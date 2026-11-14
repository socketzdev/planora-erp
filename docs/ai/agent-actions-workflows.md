# Planora Agent: mesas, estoque, auditoria e fluxo opcional de estoque baixo

## Ferramentas supervisionadas

Além de cadastrar produtos, o agente suporta propostas de **criação de mesa** e **criação de item de estoque**. O Gemini produz apenas um rascunho tipado via function calling. O servidor confere que nome, área, unidade, quantidade e mínimo correspondem às informações explicitamente presentes na mensagem; dados insuficientes produzem uma pergunta, não um cadastro.

O gestor revisa um cartão com todos os campos e aprova antes da escrita. O token HMAC é vinculado à sessão, pessoa, tenant, empresa, filial, ação e prazo de três minutos. O backend revalida a sessão, o status da empresa e as permissões de gestão com locks. As escritas usam as mesmas tabelas, restrições SQL/RLS e chaves de idempotência das telas tradicionais. Pagamentos, comandas, ajustes de saldos de estoque, transferências de mesas e exclusões **não** são oferecidos ao Gemini.

## Auditoria persistente

A migração 0100_agent_audit_stock_workflow cria a tabela food_agent_action_audit. Cada cadastro confirmado insere no mesmo contexto transacional um evento imutável com identificador de recurso, ator autenticado, escopo e chave de idempotência. Repetir a aprovação não duplica cadastro nem auditoria. A rota GET food/ai/agent/activity mostra até 30 ações da filial para gestores autorizados.

Não são gravados prompts, respostas do Gemini, cookies, tokens assinados, segredos, dados de pagamento ou informações pessoais. A auditoria cobre **ações concluídas após a migração**, não operações de outros módulos ou tentativas negadas; a timeline efêmera da interface continua separada.

## Primeiro fluxo configurável: estoque baixo

O workflow stock_low é opcional e **desativado por padrão**. Um gestor da unidade pode ativar/desativar pelo painel lateral do Agent em Food. A configuração fica em food_agent_workflow_rule, isolada por tenant, empresa e filial.

Quando um item é cadastrado com quantidade igual ou inferior ao mínimo, ou quando uma atualização atravessa o limite, o PostgreSQL cria um alerta em food_agent_workflow_alert. O trigger só registra o alerta se o fluxo estiver habilitado no momento e o acesso ocorrer pelo papel runtime autenticado com contexto de tenant. Repetições da mesma operação não emitem alertas extras. Um estoque já baixo antes da ativação não é retroativamente notificado.

A UI mostra até 20 alertas recentes com atualização manual. O workflow **não envia WhatsApp ou e-mail, não executa LLM em segundo plano, não compra itens, não altera quantidades e não tem agendamento**. É uma automação local de alertas, não um sistema de tarefas recorrentes.

## Acesso, testes e limites

Rodar a migração 0100, confirmar isolamento e permissões com PostgreSQL real e testar em navegadores e celulares. Gestores precisam ter escopo de filial e permissão manage; garçons não gerenciam estoques ou automações.

Os testes automatizados usam respostas Gemini simuladas. Antes do lançamento comercial, homologar com Gemini real, analisar prompt injection, timeouts, concorrência, rede intermitente, acessibilidade e o fluxo físico no restaurante.

Próximo ciclo: ajuste supervisionado de estoque com justificação, remanejamento seguro de mesas sem comandas pendentes, múltiplas regras de workflow, notificações autenticadas e auditoria de propostas e rejeições.
