# Escopo do piloto

Hipótese: um estabelecimento de alimentação, inicialmente pizzaria, com uma unidade e fluxo de mesa ou balcão a confirmar. A primeira entrega comercial depende de identidade e isolamento, catálogo e composição, pedidos, estoque, caixa e financeiro, fiscal dentro de cobertura homologada ou operação explicitamente delimitada, impressão quando necessária, backup restaurado e suporte. Não há piloto, parceiro fiscal, hardware ou contrato identificados. Confirmar fluxo, regras e responsável comercial antes de prometer cobertura.

Fora do primeiro incremento: outras verticais, aplicativo nativo, MRP industrial, offline geral, integrações não homologadas e promessas de emissão fiscal. Fase 01 é apenas infraestrutura de desenvolvimento e CI.


## Decisão de financeiro e impressão

O piloto registra **recebimentos manuais** (dinheiro, Pix e cartão já recebidos fora do ERP), sem gateway nem Asaas. A opção Pix não envia cobrança nem confirma liquidação bancária. O Superadmin controla ofertas, trials e acordos comerciais sem recorrência financeira automática. Ver [financeiro manual](manual-finance.md).

As comandas têm snapshot e fila persistidos, mas não há KDS, detecção automática do papel nem suporte homologado a um modelo de impressora. Produção exige teste real nas bobinas 58/80 mm, reimpressão e recuperação de conectividade.
