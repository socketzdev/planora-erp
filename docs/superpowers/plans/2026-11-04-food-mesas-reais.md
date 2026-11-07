# Mesas reais do Planora Food

**Objetivo:** permitir que uma empresa Food autorizada consulte e cadastre suas mesas, sem inventar ocupação ou pagamento.

**Arquitetura:** estender o contexto de tenant existente com uma tabela de configurações de mesas e uma concessão específica por unidade. A API usa sessão, MFA existente quando aplicável, escopos da empresa e unidade, RLS e a classificação Food do cadastro; o navegador não decide permissões. A prévia atual continua isolada.

**Limites:** empresas pendentes ou sem perfil Food não têm acesso operacional; a concessão de permissão depende de provisionamento administrativo futuro. Ocupação, comandas, pedidos, pagamentos, edição e exclusão não são simulados. A credencial runtime comprometida ainda pode forjar o contexto existente, como documentado no projeto.

## Execução e verificações

1. Em PostgreSQL de teste isolado, escrever teste HTTP que falhe antes da implementação e cubra autenticação, origem, validação, leitura por empresa, perfil Food, permissão, duplicidade e idempotência.
2. Acrescentar migração aditiva com RLS forçada, permissão por empresa e ator, chaves compostas e classificação Food consultada sem expor dados cadastrais. Reutilizar a transação e as verificações de sessão do contexto de tenant.
3. Expor leitura paginada e cadastro validado e idempotente na API. Verificar com dois tenants, unidades sem acesso, usuário sem permissão, status suspenso e reuso de conexão.
4. Ligar a tela autenticada de mesas à API, com estados de carregamento, vazio, erro e permissão; a visualização demonstrativa não será alterada. Verificar desktop e celular.
5. Executar build, lint, testes unitários e integração em banco novo isolado. Registrar o resultado e publicar somente os arquivos desta entrega.

**Evidências:** build, lint, 60 testes unitários e 20 testes de integração passaram. Em PostgreSQL isolado, foi aplicado o conjunto completo de migrações em banco novo e a atualização de uma base anterior com tenant, empresa, unidade e vínculos sintéticos preservados. A interface foi exercitada com duas unidades, cadastro persistido e retirada de permissão. Revisão independente não encontrou achados concretos; o risco de credencial runtime comprometida permanece.
