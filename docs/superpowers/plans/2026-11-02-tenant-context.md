# Contexto de cliente e isolamento inicial

## Objetivo

Criar a primeira base verificável de tenants, empresas, unidades e vínculos sem habilitar criação ou operação comercial antes de existir autorização administrativa e auditoria suficientes.

## Entregas

1. Modelar tenant, membership, empresa, unidade e escopos explícitos de empresa/unidade com chaves compostas que rejeitam referências entre tenants.
2. Aplicar RLS às tabelas privadas, acesso de somente leitura ao runtime e contexto de usuário/tenant local à transação; ausência de contexto deve retornar zero linhas.
3. Expor apenas leituras autenticadas: lista de tenants vinculados e contexto de um tenant com empresas e unidades autorizadas. O identificador solicitado é seleção, nunca prova de acesso.
4. Demonstrar com PostgreSQL e sessões reais o isolamento A/B, escopos distintos dentro do mesmo tenant, suspensão, identificação inexistente, ausência de contexto e reutilização de conexões. Validar as chaves compostas com tentativas de vínculo cruzado.

## Limites

Essa etapa não concede escrita ao runtime, não provisiona clientes nem substitui o fluxo de concessão com ator auditado. O contexto SQL é configurado pelo servidor a partir da sessão autenticada; credencial de runtime comprometida ou injeção SQL que permita alterar o contexto ainda exige outras defesas. Autorização de arquivos, filas, relatórios e operações em andamento ainda não existe e não deve ser declarada implementada.

## Verificação

Testes de integração com banco isolado e autenticação real; build, lint, tipos, testes unitários e suíte de integração. Alterações de política e suspensão devem ser verificadas novamente a cada requisição.
