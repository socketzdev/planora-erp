# Registro

01/11/2026: início documental da Fase 00; cópia integral da especificação e registros de preparação. Nenhuma alteração de produto ou dados.

01/11/2026: workspace inicial, health HTTP, página de estado, testes básicos e configuração de CI; CI remoto e banco ainda pendentes.

01/11/2026: base de dados de desenvolvimento e testes com PostgreSQL/Drizzle, migration, papéis, readiness, lint, testes de integração e instalação limpa; configuração CI expandida. CI remoto continua pendente.

01/11/2026, revisão: privilégios padrão de banco reduzidos, testes de isolamento do banco de teste fortalecidos, workflow verificado sintaticamente e comandos reproduzidos em instância nova.

02/11/2026: adicionados MFA por sessão, proteções de autenticação e catálogo inicial de ecossistemas, segmentos e módulos planejados. O console passa a apresentar navegação, busca e temas claro/escuro. A especificação completa do Superadmin foi preservada no repositório; a maior parte dos módulos permanece pendente.

02/11/2026: incluído comando interativo de bootstrap para desenvolvimento local, sem senha padrão, e índice de e-mail sem distinção de caixa. A concessão auditável para produção permanece pendente.

02/11/2026: adicionados papéis internos e permissões distintas de leitura, invalidação de MFA por mudanças de atribuição/política e registro técnico das mudanças. A identidade do operador humano e a retenção independente da auditoria ainda não foram implementadas.

02/11/2026: endurecidas as funções de auditoria, bloqueado TRUNCATE nas tabelas de segurança e registrada uma fotografia consistente dos papéis, permissões e atribuições. A migração usa NOWAIT e deve ser repetida manualmente caso uma transação concorrente esteja escrevendo nesses dados.

02/11/2026: adicionados modelos de tenant, empresa, unidade, vínculo e escopos; RLS e rotas autenticadas de leitura com paginação e contexto transacional. Provisionamento e gestão de vínculos continuam pendentes.

02/11/2026: adicionada consulta protegida aos papéis e permissões internas, com página de segurança, atualização periódica e manual e permissão de leitura específica. A gestão de operadores e concessões continua pendente.
