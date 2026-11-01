# Evidências

01/11/2026: `node --version` v24.18.0; `npm --version` 11.16.0; `pnpm --version` 11.25.0. `psql --version`, `redis-server --version` e `docker --version`: comando não encontrado. `git status --short --branch`: diretório não é repositório. `npm view` retornou versões registradas em docs/versions.md. Nenhum teste de produto foi executado.

01/11/2026: `pnpm build` e `pnpm typecheck`: sucesso na API e web. `pnpm test`: 2/2 testes passaram (PORT ausente e resposta HTTP /health sem segredo de teste). `pnpm install --frozen-lockfile`: sucesso no workspace atual. CI remoto, checkout limpo, PostgreSQL, RLS e UI em navegador não testados. Testes iniciais falharam antes de haver aplicação compilada; essa falha não demonstrou comportamento funcional específico.

01/11/2026, continuação: Podman PostgreSQL 18.6; script `scripts/local-db.sh` criou instância independente, dois bancos e dois papéis. Em cópia limpa: `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (3/3) e `pnpm test:integration` (2/2) passaram. O teste reaplica migração, consulta pelo runtime e confirma erro 42501 em CREATE TABLE; readiness conectou ao banco real. Migração dev aplicada. Após incluir verificação de falha da readiness, `pnpm test` e `pnpm lint` passaram novamente. `pnpm audit --prod` retornou nenhuma vulnerabilidade conhecida. Não houve execução do CI no GitHub nem validação visual em navegador.

01/11/2026, revisão da base: actionlint 1.7.12 passou para workflow; comandos reproduzidos em instância PostgreSQL 18.6 nova: pnpm install --frozen-lockfile, build, lint, typecheck, test 3/3 e test:integration 2/2. UI inicial observada em navegador local. Migration 0001 e teste de permissões revistos: acesso explícito à tabela de fundação e nenhum SELECT concedido por padrão a tabelas futuras. Pipeline remoto ainda não executado; repositório local não tem remoto.

01/11/2026: prova isolada Better Auth 1.7.14 com PostgreSQL real passou cadastro, sessão, logout, rejeição da sessão anterior e novo login. Não testa integração Nest/Drizzle, MFA ou RLS; veja ADR 003. Após revisão, build, lint, typecheck, 3 testes API e 2 de integração passaram novamente no workspace.

01/11/2026: GitHub Actions passou no commit 9815211beaac4232775007e57b7c2fe0dc246f8c, incluindo instalação, build, lint, tipos, testes de API e integração PostgreSQL: https://github.com/socketzdev/planora-erp/actions/runs/41272396421

01/11/2026: painel de plataforma: `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5 API, 3 web) e `pnpm test:integration` (8) passaram em PostgreSQL local de teste. Verificado HTTP 401 sem sessão, 403 para conta comum e 503 `MFA_NOT_AVAILABLE` para administrador sem MFA. Conta sintética criada para verificação visual em navegador e excluída ao terminar; nenhum dado administrativo é apresentado.

Revisão adicional: protegida a migração dos testes por validação prévia das duas URLs; `pnpm test` passou com 7 testes API e 3 web. A suíte de 8 integrações passou após verificar renovação do cookie, desativação do papel e ausência de privilégios de escrita/concessão no cadastro de administradores. Conta sintética comum conseguiu encerrar a sessão após perda de acesso. Revisão visual do shell bloqueado realizada em celular e desktop.
