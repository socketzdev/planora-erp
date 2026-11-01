# Inventário e versões — 01/11/2026

Ambiente observado: Node v24.18.0, npm 11.16.0, pnpm 11.25.0; psql, redis-server e docker não encontrados no PATH. Diretório inicial vazio, sem repositório Git. Node 24 é linha LTS, mas a instalação local não foi conferida contra atualizações de segurança. PostgreSQL e Redis não foram instalados ou conectados.

Consultas `npm view` em 01/11/2026: Vite 8.3.5 (Node ^20.19 ou >=22.12), NestJS core 12.3.2 (>=20), Drizzle ORM 0.45.4, Vitest 5.0.5 (Node ^22.12, ^24 ou >=26), TypeScript 7.0.2 (>=16.20), Playwright test 1.64.1 (>=20), pnpm 11.25.0 (>=22.13). Esses são resultados do registro, não pins aprovados: instalação conjunta, peer dependencies e execução ainda não foram verificadas. Nenhuma biblioteca foi instalada. Avaliar segurança e versões estáveis específicas com lockfile antes da implementação; não selecionar automaticamente apenas por serem as mais recentes.

PostgreSQL 18.6 consta como suportado na [política oficial](https://www.postgresql.org/support/versioning/); é candidato para desenvolvimento, sem servidor testado. [Node releases](https://nodejs.org/en/about/previous-releases); [guia Vite](https://vite.dev/guide/); [Drizzle](https://orm.drizzle.team/). Datas e compatibilidade devem ser revalidadas na instalação.

Fundação instalada com lockfile: Nest 12.3.2, React 19.3.1, Vite 8.3.5, TypeScript 5.9.3, pnpm 11.25.0, Node local 24.18.0. Build e typecheck passaram juntos; isso não valida Drizzle nem integração com PostgreSQL. Conferir patches e avisos de segurança antes de produção.

Continuação: PostgreSQL 18.6 em Podman; Drizzle ORM 0.45.4, drizzle-kit 0.31.11, pg 8.23.1, ESLint 10.14.0, typescript-eslint 8.72.1 instalados em lockfile e testados juntos. pnpm audit --prod não reportou vulnerabilidades conhecidas no momento da execução. O instalador registrou duas subdependências obsoletas de desenvolvimento do drizzle-kit; acompanhar atualizações antes de produção.
