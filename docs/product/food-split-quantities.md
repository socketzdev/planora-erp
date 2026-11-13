# Planora Food: divisão de quantidades de uma mesma linha

O fechamento **Por itens** agora pode atribuir as unidades de uma mesma linha da comanda a pagantes diferentes.

## Uso
1. Abra uma mesa e envie os itens à produção.
2. Solicite a conta, para congelar preços e taxa de serviço.
3. Escolha **Dividir conta → Por itens**.
4. Em cada produto, use **Tudo para** para atribuir a linha inteira, ou expanda **Distribuir unidades individualmente**.
5. Informe a quantidade de cada unidade consumida por pessoa. O controle redistribui automaticamente o restante sem inventar ou perder unidades.
6. Selecione um meio manual já recebido para cada pagante, revise os valores e confirme o fechamento.

O servidor verifica, em uma única transação PostgreSQL, se a soma de quantidades de cada linha coincide exatamente com a comanda; proíbe duplicação da combinação linha/pessoa e rateia a taxa proporcionalmente. A persistência no banco já suportava atribuir quantidades por pagante, e a nova interface expõe essa capacidade.

Não é pagamento parcial ao longo de várias horas: **todas as partes são registradas juntas no fechamento**. Ninguém pode finalizar se tiver valor zero, se alguma unidade faltar ou se a soma do dinheiro divergir. O limite operacional atual é de 30 pessoas e 200 atribuições. Sem gateway, Pix automático ou emissão fiscal.

Realizar testes visuais adicionais em celulares pequenos, navegação por teclado, acessibilidade e rede lenta antes de um piloto real.
