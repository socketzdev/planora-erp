# Fundação do Superadmin Enterprise

**Objetivo:** iniciar a implementação da especificação integral em `docs/specs/superadmin-enterprise.md`, começando por dados de catálogo reais e por uma navegação fiel às áreas administrativas solicitadas.

**Arquitetura:** o backend mantém as definições de ecossistemas e segmentos em PostgreSQL. A leitura usa a mesma autorização por administrador e prova MFA da visão geral, validada em cada requisição. A interface diferencia claramente funções disponíveis e áreas ainda não implementadas. Não há registros ou métricas inventadas.

## Entregas desta etapa

1. Persistir o catálogo inicial Food, Beauty, Retail, Imob e Services, com seus segmentos e módulos planejados indicados na especificação. O runtime somente lê as tabelas; alterações comerciais aguardam permissões granulares e auditoria.
2. Expor a leitura apenas a sessões internas com MFA verificado. Testar 401/403/428, acesso válido, revogação e privilégios SQL.
3. Atualizar o console com navegação coerente, catálogo consultável e tema claro/escuro. Identificar as demais áreas como futuras, sem ações simuladas.
4. Validar build, lint, tipos, testes e integração PostgreSQL, além de inspeção visual; registrar pendências e publicar a branch revisável autorizada.

## Dependências das próximas etapas

O catálogo não implementa isolamento entre tenants, empresas, cobrança, planos, Asaas, fiscal, suporte, RBAC granular, auditoria administrativa completa, recuperação de MFA ou operações de cliente. Esses recursos exigem implementação e testes próprios antes de serem liberados.
