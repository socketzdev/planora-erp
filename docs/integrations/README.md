# Integrações

**Decisão atual:** não utilizar Asaas nem outro gateway de pagamento. Pix/cartão/dinheiro são registrados manualmente após o operador conferir o recebimento fora do ERP. Ofertas e contratos comerciais do Superadmin também são manuais, sem recorrência automática.

A impressão de comandas usa fila durável por unidade no PostgreSQL e via térmica 58/80 mm no navegador. O browser não confirma a saída física: o operador precisa conferir e registrar. **Não usamos KDS.**

Não existem fornecedores fiscais, de mensageria ou de impressão de rede homologados. Toda integração futura exigirá contrato, política de falhas, sandbox e validação. PostgreSQL é infraestrutura local, não integração comercial.

Ver [decisão de financeiro manual](../product/manual-finance.md).
