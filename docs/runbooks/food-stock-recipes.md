# Planora Food: fichas técnicas e consumo automático

## Como funciona

Em **Food → Estoque → Fichas técnicas**, selecione um produto do cardápio, vincule insumos já cadastrados e informe o consumo de **uma unidade** do produto. Exemplo: Pizza Margherita usa Muçarela (0,250 kg) e Massa (1 un). Quantidades têm até três casas decimais. O cálculo é decimal no PostgreSQL.

A partir de uma ficha salva, **novos eventos** realizam baixa automática na mesma transação:
- Mesa: quando rascunhos são enviados à produção; não ao adicioná-los ao carrinho, nem ao cobrar.
- Balcão: quando a venda manual é registrada no PDV.
- Delivery: quando o pedido é cadastrado, não apenas quando sai para entrega.

A configuração é por tenant, empresa, unidade e produto. Um produto **sem ficha** não sofre baixa presumida. Alterações não retroagem a pedidos já registrados.

## Segurança e falhas

- Apenas gestor autorizado pode cadastrar ou substituir fichas. O perfil garçom não pode consultar estoque/receitas pela API.
- As gravações utilizam funções restritas, com RLS forçada e auditoria de alterações.
- Um lock por unidade serializa novas baixas e a substituição de fichas; os saldos são verificados no banco e não ficam negativos.
- Se faltar **qualquer insumo** configurado, o envio da comanda, venda de balcão ou entrega falha com código 409 INSUFFICIENT_STOCK. O banco desfaz todos os movimentos e lançamentos daquela tentativa.
- Retries de vendas do PDV e delivery com a mesma chave não debitam de novo; reenviar uma comanda já enviada também não faz segunda baixa. O histórico vincula movimento e origem.
- Excluir ou substituir uma receita gera registro do ator e estado anterior/novo, mas não altera baixas antigas.

## Cancelamento, perdas e devoluções

**Não existe reposição automática após cancelamento** de comanda enviada ou entrega cadastrada. Alimentos podem já ter sido preparados, usados ou descartados. O gestor precisa conferir fisicamente e registrar ajuste com motivo. A devolução automática inventaria saldo físico.

## Limitações

- Sem conversão automática entre kg/g ou l/ml: a quantidade da ficha usa a unidade exata do estoque.
- Sem semipreparados, variações/adicionais, lotes, validade, fornecedores, custo médio, custos por prato ou inventário cíclico.
- Produtos sem ficha continuam vendáveis sem reduzir estoque. Configure todas as receitas relevantes antes de usar saldos para compras.
- Os saldos da UI podem ficar desatualizados; a validação final ocorre no PostgreSQL.
- Sem baixa retroativa, reposição física automática ou compensação financeira.

## Homologação

Testar em piloto: duas filiais e usuários, unidades decimais, concorrência de vendas, estoque no limite, falta no segundo ingrediente (rollback integral), cancelamento, rede, reenvios e inventário físico. CI verde não é prova de estoque real.