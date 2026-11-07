# Fase 01 — fundação e CI

## Situação

Fundação local implementada e verificada: monorepo pnpm; API Nest com `/health` e `/ready`; web React/Vite; PostgreSQL de desenvolvimento e teste; usuários distintos para migração e runtime; migrations Drizzle; lint, typecheck, build e testes; instruções locais; workflow de CI com PostgreSQL efêmero.

A instalação em cópia limpa e os comandos do workflow foram executados localmente. O arquivo do workflow passou em actionlint. O teste de integração verifica que runtime não tem privilégios administrativos, de criação no esquema ou concessão automática de leitura em tabelas futuras. Uma migration revoga a concessão antiga e dá acesso explícito à tabela de fundação.

## Portão de CI

GitHub Actions executou com sucesso no commit 9815211beaac4232775007e57b7c2fe0dc246f8c: https://github.com/socketzdev/planora-erp/actions/runs/41272396421.

A fase 01 não implementa login, isolamento entre clientes, vendas, pagamentos ou emissão fiscal. Esses requisitos pertencem às fases seguintes e não estão homologados.
