# Planora Agent: ferramentas supervisionadas e auditoria do servidor (2026-11-14)

## Ferramentas disponíveis nesta etapa

O Food oferece três ações de cadastro supervisionadas, sempre após revisão e clique no botão de aprovação:
- **Produto**: nome, descrição opcional, categoria e preço explícito em reais, convertido para centavos.
- **Mesa**: nome, área e capacidade (a capacidade só pode ser definida quando foi explicitamente informada).
- **Insumo de estoque**: nome, unidade, quantidade inicial e estoque mínimo. As duas quantidades precisam ser explícitas, sem arredondamento superior a três casas decimais.

O Gemini **só produz rascunhos** por function calling. O backend valida a ferramenta solicitada, a ausência de outros campos, o escopo de empresa/filial, a sessão do usuário, a expiração de três minutos e a assinatura HMAC. Na confirmação, refaz as permissões de gerente e escreve com chave UUID de idempotência. O servidor não permite alterações de saldo, exclusão de mesa, transações financeiras, cobrança, gatilhos automáticos nem ações de Superadmin por esse chat.

## Auditoria persistente

A migração \`0100_agent_audit_events\` cria \`food_agent_audit_event\`, com RLS forçada. O runtime não recebe SQL SELECT/INSERT/UPDATE/DELETE na tabela; só pode chamar duas funções SECURITY DEFINER com contexto de sessão e permissões de gestão revalidados.

- \`prepared\`: uma proposta assinada foi preparada e registrada, sem aprovação final.
- \`completed\`: a escrita e o evento de auditoria são gravados **na mesma transação**. Falhas revertidas não ficam marcadas como concluídas. Eventos são imutáveis e replays idempotentes não inserem duplicatas.
- Cada evento registra apenas tenant, empresa, filial, operação, ator, tipo de ação, UUID opcional do recurso e horário. Nunca armazena texto do prompt, resposta Gemini, telefone, senha, chave, token bearer ou detalhes financeiros.
- A rota autenticada \`GET .../food/ai/agent/audit\` retorna até 30 eventos da unidade, apenas a um gestor com autorização e sessão atual. A aba Atividade distingue essa trilha persistida da linha do tempo de conversa local.

As propostas existentes de cadastro de produto emitidas **antes da migração** podem gerar um evento \`completed\` sem o correspondente \`prepared\`. A tela poderá recarregar a auditoria sob demanda e depois de operações confirmadas.

## Limitações

Os fluxos do Gemini devem ser homologados com chave real e mensagens em português (variações de unidades, valores e nomes de mesas). O banco isolado e os testes automatizados não substituem uso real em celulares, performance visual, políticas LGPD e revisão de múltiplas instâncias. Ainda não existem automações agendadas ou por gatilho, porque ações recorrentes exigem esquema de consentimento, retenção, cancelamento e política de execução por empresa. Esse é um passo **posterior** à homologação das ferramentas supervisionadas.
