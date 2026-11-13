# Planora Food: caixa manual por turno

## Escopo

A tela **Food → Financeiro → Caixa por turno** permite abrir caixa com troco inicial, registrar suprimento/sangria, acompanhar dinheiro em espécie registrado e fechar turno mediante contagem física. Trata-se de **controle interno manual**, não de comprovação de liquidação bancária ou autorização para receber pagamentos.

Somente gerente/caixa com permissão de gestão da unidade pode operar o turno. Atendentes escalados como garçons não podem ler os números nem gravar movimentações. Cada empresa e filial tem um turno independente. A base de dados exige RLS forçada.

## Recebimentos incluídos

Ao registrar um recebimento em **dinheiro** enquanto há um turno aberto, o PostgreSQL vincula a operação ao turno na mesma transação. São vinculados:
- Fechamentos de mesas pagos integralmente em dinheiro;
- Parcelas efetivamente marcadas como dinheiro em fechamento dividido;
- Vendas do PDV de balcão recebidas em dinheiro;
- Entregas com recebimento manual em dinheiro após o estado entregue.

Meios Pix, crédito, débito e vale **não** entram no dinheiro contado. Eles continuam visíveis nos relatórios gerais do ERP, mas sem integração com bancos ou adquirentes.

**Atenção:** vendas registradas *antes de abrir* ou *depois de fechar* um turno não entram retroativamente nele. Não presuma que o dinheiro esperado equivale a todo o faturamento do dia.

## Operações

1. Abra um turno em uma filial e informe o troco físico inicial.
2. Registre cada suprimento ou sangria com valor e motivo. Sangria superior ao dinheiro esperado é recusada.
3. Ao encerrar, conte fisicamente as notas e moedas e informe o valor contado.
4. O fechamento grava o valor esperado, o contado, a diferença e o operador responsável. Uma nova tentativa com a mesma contagem devolve o mesmo resultado; mudar a contagem de um turno já fechado gera conflito. Não é permitido editar um turno fechado pelo painel.

Repetição da mesma chave de abertura ou movimentação não causa lançamento duplicado. Operações simultâneas e fechamento usam travas no banco. Cada turno possui no máximo uma abertura ativa por unidade.

## Limitações e homologação

Não há conciliação bancária, comprovante fiscal, estorno, devolução de venda ou fechamento cego, nem exportação contábil. Não há garantia de que o valor declarado foi recebido fisicamente.

Antes de colocar em restaurante real, testar dois caixas simultâneos, queda de conexão, fechamento durante venda, pagamento dividido, diferença negativa, sangria grande, filial cruzada, relatórios e revogação de acesso. Definir responsáveis, rotina de conferência física e guarda de numerário.
