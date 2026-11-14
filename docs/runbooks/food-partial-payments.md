# Planora Food: recebimentos parciais e estorno manual auditável

## Fluxo operacional

O caixa ou gerente autorizado entra em **Mesas → Finalizar pagamento → Receber em parcelas**. Antes de qualquer recebimento, solicite a conta: o sistema congela os itens e a taxa de serviço daquela sessão. Informe o valor exato em reais (conversão sem float), escolha dinheiro, Pix, cartão ou vale-refeição e marque que o pagamento **já foi recebido fora do Planora**.

Cada parcela recebe um UUID de idempotência e fica registrada na tabela `food_session_partial_receipt`, com operador, forma, valor e horário. O envio da mesma chave com os mesmos dados retorna replay sem criar segunda receita. Valores acima do saldo são recusados. Até 30 parcelas simultâneas, 100 registros de histórico incluindo estornos. Todas as operações passam por locks de sessão PostgreSQL e validação de escopo e gestor, inclusive dentro das funções SQL.

O fechamento da mesa ocorre **somente quando a soma ativa das parcelas alcança o valor exato da conta**. Nesse mesmo commit, cria-se um único `food_payment`, uma decomposição `food_payment_split` para 2 ou mais parcelas, um evento de fechamento e a liberação da mesa. Se houver apenas um pagamento integral pelo formulário de parcelas, o consolidado mantém o método original e não cria split de uma pessoa.

## Proteção contra dupla cobrança

Assim que houver parcela ativa, os endpoints antigos de fechamento integral, divisão igualitária e divisão por itens são bloqueados por um gatilho de banco com erro `PARTIAL_PAYMENT_EXISTS`. Não é possível trocar a taxa, alterar preços/quantidades ou cancelar itens financeiramente registrados. Em erro de rede, o operador consulta o histórico e repete somente com a mesma chave e os mesmos valores. Outro terminal pode receber ao mesmo tempo, mas o lock serializa as operações e impede exceder o saldo.

## Estorno de uma parcela pendente

Um estorno em uma conta ainda **não quitada** requer confirmação da devolução real e justificativa entre 8 e 200 caracteres. O recebimento original não é deletado; recebe data/operador/motivo e o histórico recebe evento `reversed`. A mesma justificativa pode ser repetida sem criar segundo estorno. O saldo da mesa aumenta. Não há estorno bancário automático para Pix/cartões, sendo necessário efetuar a devolução manualmente.

Após a quitação integral, o sistema **não desfaz o pagamento consolidado** por este módulo. Uma devolução de venda já fechada requer processo de cancelamento/refund separado e impacto em relatórios e documentos fiscais, ainda não implementados; não reabra a mesa ou altere valores diretamente via SQL.

## Conciliação do caixa físico

Parcelas em dinheiro entram no turno aberto ao serem recebidas, não quando a mesa é fechada. O fechamento consolidado com `partial_installments=true` não duplica a entrada de dinheiro. Se um recibo em espécie tiver sido registrado num turno, sua devolução exige outro turno aberto (pode ser o mesmo) com dinheiro suficiente. O estorno gera um movimento tipo `refund` que reduz o valor esperado do turno, deixando a entrada e a devolução independentes no histórico. O resumo distingue sangria de estorno em `refundCents`.

O fechamento de turnos já encerrados não é alterado retroativamente. Devoluções ocorridas em turnos posteriores impactam o turno atual. Recibos em espécie fora de um turno aberto não geram lançamento de caixa, por isso é recomendável exigir abertura de caixa no procedimento operacional da loja.

## Privacidade e permissões

Não há gateway, captura de dados de cartão, transação Pix, integração de adquirente, emissão de NFC-e ou conciliação bancária. O registro é apenas declaratório, feito pelo gestor. Garçons escalados não podem usar os endpoints financeiros, e não há INSERT/UPDATE/DELETE direto para a role runtime; funções `SECURITY DEFINER` verificam permissão novamente.

## Testes e homologação

Automação cobre idempotência, valores de centavos, estorno, RLS, origem CSRF, corrida de sessões, impedir duplo fechamento, taxa congelada, alteração de itens, fluxo de dinheiro e diferença esperada no fechamento do caixa. Antes de produção, testar num PDV real, com diferentes perfis, várias filiais e internet instável. Não trate o lançamento manual como comprovante de pagamento efetivamente compensado.
