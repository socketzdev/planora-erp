# Painel da plataforma

Objetivo: console interno do Planora coerente com o login e com a especificação `docs/specs/superadmin-enterprise.md`, sem confundir identidade, privilégio e dados de clientes.

- O servidor exige sessão, papel de plataforma ativo, permissão específica e confirmação TOTP por sessão para a visão geral e o catálogo. O runtime tem leitura, mas não escrita, sobre o papel e os catálogos.
- A estrutura visual cobre as áreas principais pedidas; navegação, busca de páginas, tema e catálogo inicial funcionam. Áreas e indicadores ainda não implementados são identificados explicitamente.
- A área de segurança apresenta papéis e permissões cadastrados, atualizados periodicamente, mediante permissão específica e MFA. Ela não altera concessões.
- O catálogo de Food, Beauty, Retail, Imob e Services contém segmentos e módulos **planejados** conforme a especificação. Ele não representa adoção, assinaturas ou serviços em operação.
- A concessão com operador identificado, recuperação de MFA, sessão interna independente, gestão completa de RBAC, auditoria independente e isolamento multi-tenant em todos os serviços ainda são dependências antes da liberação de operações administrativas e dados de clientes.
- Testes cobrem ausência de sessão, conta comum, administrador sem prova MFA, prova de outra sessão, revogação de papel, alteração do fator e consulta do catálogo.
