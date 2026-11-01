# Estado

Fase ativa: 01, implementação local concluída e CI remoto pendente. Repositório privado socketzdev/planora-erp inicializado; base publicada no commit c334047b9039c3eea32c60b157005bc2aa28350e.

Base entregue: monorepo pnpm, React/Vite, API Nest com health e readiness, PostgreSQL de desenvolvimento e teste, migrações Drizzle, usuários separados, lint, tipos, testes, instruções e workflow CI. A migration 0001 remove a concessão automática de leitura em tabelas futuras e concede leitura apenas à tabela de fundação. Testes exigem banco isolado local, verificam papéis e não executam DDL para testar privilégios.

Evidências em 01/11/2026: página inicial observada no navegador; `actionlint` sem erros; reprodução local dos comandos do workflow em PostgreSQL 18.6 novo: instalação congelada, build, lint, typecheck, 3 testes API e 2 integrações passaram. `pnpm audit --prod` sem vulnerabilidades conhecidas. Isso não é execução do GitHub Actions.

Próxima tarefa: executar CI no GitHub e registrar commit e resultado. A prova isolada de Better Auth validou cadastro, sessão, logout e revogação com PostgreSQL; integração Nest/Drizzle, MFA e convites seguem pendentes. Antes da fase 02, concluir avaliação de identidade e controles ASVS pertinentes; implementar e testar identidade, revogação e isolamento tenant A/B. A base não é ERP comercial e não tem login, RLS ou funções de negócio implementadas.
