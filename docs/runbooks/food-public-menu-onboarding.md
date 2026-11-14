# Configuração inicial e cardápio digital (opcional)

## Onboarding Food

O Superadmin cria empresa + filial Matriz, prepara o provisionamento e mantém tenant pendente. Ainda exige responsável, plano, aceite, pré-verificação e aprovação manual com MFA. Nenhuma conta, permissão nem pagamento são autorizados automaticamente.

Depois da ativação e da atribuição legítima de acesso gerencial, **Food → Configurações → Preparação da unidade** mostra mesas e produtos existentes. O botão **Preparar 6 mesas iniciais** funciona somente para uma filial vazia: cria Mesa 01–06, área Salão, capacidade 4, em uma transação; nunca sobrescreve um salão existente ou cria vendas ou preços fictícios. Permissões e equipe são configuradas separadamente.

## Cardápio QR de leitura

Em **Food → Cardápio**, o gerente pode ativar a publicação da unidade. Por padrão é desligada. A API pública usa apenas identificador aleatório de 128 bits, verifica empresa ativa e permite somente os campos nome, descrição, categoria e preço de até 200 itens. Nenhum pedido, sessão, custo ou contato é publicado. O cliente abre `/menu/<publicId>`. QR gerado localmente por biblioteca MIT vendorizada; nenhum terceiro recebe a URL. Substituir QR revoga link anterior, desativar remove o acesso público imediatamente.

Em localhost, o QR aponta para o computador local e só funciona no mesmo aparelho. Para clientes usarem na mesma rede, é necessário endereço HTTPS alcançável por seus celulares. Antes de publicar dados no mundo real, revisar LGPD e as implicações de divulgação de preços por unidade.

A publicação não permite pedidos, cobrança ou autoatendimento; essas funções não foram autorizadas.
