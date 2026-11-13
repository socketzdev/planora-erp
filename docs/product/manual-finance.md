# Escopo comercial: financeiro manual e sem gateway

**Decisão vigente: 12/11/2026.** Não é evidência de homologação de produção.

## Comportamento esperado

- Recebimentos em dinheiro, Pix, crédito, débito e vale são **registrados manualmente** apenas depois de conferidos pelo operador fora do ERP.
- Pagamentos de comanda usam `sessionId` imutável: repetição após perda de resposta recupera o lançamento original, sem duplicá-lo ou fechar outra sessão.
- O PDV registra vendas manuais e o financeiro soma **lançamentos registrados**, não saldo de banco ou liquidação confirmada.
- O Superadmin configura ofertas, trials e acordos manuais, sem cobrar ou suspender automaticamente empresas por débito.
- Reconciliação diária do caixa e verificação de comprovantes externos são responsabilidades operacionais explícitas.

## Deliberadamente fora do escopo

- Asaas, Pix QR dinâmico, cartão integrado, gateway, webhooks de cobrança, link de pagamento e recorrência automática.
- Emissão fiscal automática ou garantia de cumprimento fiscal. O estabelecimento deve usar procedimento legal válido quando necessário.
- KDS e impressão silenciosa. O navegador não garante que a via foi impressa.

## Comandas de produção

A confirmação de itens e a geração da via de impressão são atômicas no PostgreSQL. A via contém snapshot de itens, mesa e atendimento, e fica na fila da unidade até conferência humana. Falha de conexão permite recuperação e reimpressão sem gerar novo pedido. A confirmação na fila significa apenas que **um operador declarou ter conferido o papel**, não atestado criptográfico da impressora.

## Bloqueios para considerar pronto para produção

- Testar impressoras físicas 58/80 mm, drivers, falta de papel, reimpressão e queda de rede/energia.
- Praticar backup, restauração e rollback de migração e validar monitoramento.
- Implementar recuperação de MFA, segregação da identidade administrativa e auditoria independente.
- Concluir provisionamento, regras comerciais, ativação, permissões e testes de concorrência.
- Definir emissões fiscais obrigatórias, suporte e piloto real com funcionários.
