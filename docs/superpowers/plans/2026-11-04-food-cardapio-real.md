# Catálogo inicial real do Planora Food

**Objetivo:** permitir consultar e cadastrar produtos reais por unidade, preparando o catálogo para futuros pedidos sem registrar vendas.

**Arquitetura:** PostgreSQL com escopos de tenant, empresa e unidade, permissão de gerenciamento de catálogo distinta da permissão de mesas, RLS e idempotência. A API valida e armazena preços em centavos; a interface autenticada usa os dados do servidor. A prévia permanece independente.

**Limites:** concessão de permissões e vínculo do responsável ainda dependem do provisionamento; edição, exclusão, disponibilidade por horário, composição, estoque, pedidos e pagamento não serão simulados.

1. Escrever testes que falhem antes da implementação para listagem, cadastro, duplicidade, unidade, permissão, idempotência e validação do preço.
2. Implementar migração aditiva e API com classificação Food, RLS forçada, sessão, origem, autorização e bloqueio de revogação durante a escrita.
3. Ligar a tela Cardápio às unidades autorizadas e aos produtos reais, com estados de erro e valores em reais.
4. Testar API e interface em PostgreSQL isolado, executar build, lint e testes, verificar migrações e registrar as limitações.

**Verificação:** build, lint, 67 testes unitários e 21 testes de integração passaram. Cadastro, troca de unidade e apresentação móvel foram exercitados no navegador com dados sintéticos. A migração foi ensaiada em banco isolado existente com usuário, empresa, unidade e mesa preservados, e aplicada ao banco local após backup verificado. O gerenciamento das permissões e o vínculo do responsável permanecem pendentes.
