# Planora — base de desenvolvimento

Monorepo inicial com React/Vite, API NestJS, PostgreSQL e Drizzle. Não é um ERP comercial: identidade, isolamento de clientes, vendas, estoque, financeiro e fiscal pertencem a fases posteriores.

## Preparação local

Requisitos: Linux, Node 24.18.0, pnpm 11.25.0 e PostgreSQL 18.6. Não é necessário Docker. Em uma instalação PostgreSQL **nova e isolada**, execute `psql -v ON_ERROR_STOP=1 -U postgres -f scripts/init-local.sql` como administrador. O script cria usuários e bancos de desenvolvimento e teste; não execute em banco existente ou produção. As senhas são exemplos públicos exclusivos do ambiente local.

Alternativa com Podman: `./scripts/local-db.sh` cria uma instância exclusiva na porta 55439 e executa o mesmo SQL. Ele não substitui um container já existente. Para iniciar e parar depois: `podman start planora-local-postgres` e `podman stop planora-local-postgres`.

Na raiz do projeto:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
export TEST_DATABASE_URL='postgresql://planora_runtime:local_runtime_only@127.0.0.1:55439/planora_test'
export TEST_MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_test'
pnpm test:integration
```

Ajuste a porta caso use PostgreSQL instalado diretamente. Os testes exigem explicitamente banco `planora_test` e não o recriam. A migração utiliza credencial diferente da aplicação. Para desenvolvimento:

```bash
export MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_dev'
pnpm --filter @planora/api db:migrate
export DATABASE_URL='postgresql://planora_runtime:local_runtime_only@127.0.0.1:55439/planora_dev'
PORT=3000 pnpm --filter @planora/api start
```

Em outro terminal execute `pnpm --filter @planora/web dev`. API local: `/health` indica processo ativo; `/ready` consulta o banco e devolve 503 se ele estiver indisponível. O serviço escuta apenas em 127.0.0.1. Os scripts e senhas acima não são adequados a produção. O usuário runtime tem apenas leitura na tabela de fundação, sem capacidade de criar tabelas.

Consulte [estado](docs/progress/STATE.md), [especificação](PLANORA_MASTER_SPEC.md) e [plano](docs/plans/phase-01.md).
