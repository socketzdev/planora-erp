# Requisitos iniciais e evidências necessárias

| ID | Comportamento | Aceite futuro |
|---|---|---|
| R01 | Isolar tenants e unidades | Testes reais A/B por API e banco com pool reutilizado e contexto ausente |
| R02 | Manter integridade financeira | Transação, precisão decimal, idempotência e concorrência testadas |
| R03 | Operar pedido de alimentação | Fluxo piloto observado, preço autoritativo e estados independentes |
| R04 | Controlar estoque | Movimentos rastreáveis e reconciliação |
| R05 | Tratar integrações | Contrato real, retry/idempotência e homologação por provedor |
| R06 | Recuperar operação | Backup restaurado, runbooks e exercício de recuperação |
| R07 | Provisionar com segurança | Convite, escopo, permissões e checklist verificáveis |
| R08 | Executar fundação local | Instalação limpa, health, validação de ambiente, banco isolado e CI |

Todos pendentes; a especificação completa contém critérios adicionais.
