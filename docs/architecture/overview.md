# Arquitetura proposta

## Estado observado em 02/11/2026

O monorepo já contém interface React/Vite, API NestJS, login e MFA, catálogo, permissões internas, diretório de empresas em leitura e fundação de tenants/empresas/filiais com RLS para leituras. O console usa a sessão de identidade existente; sessão interna independente, worker, filas e serviços comerciais ainda não existem. Consulte a [auditoria](../progress/2026-11-02-auditoria-nucleo-saas.md) e a [ADR 004](adr/004-nucleo-saas.md) para limites e ordem de evolução. A proposta original abaixo é histórica e não descreve o estado atual.

## Proposta original

Monólito modular: React/Vite para operação, API NestJS, PostgreSQL, contratos compartilhados e worker quando houver processamento assíncrono. Monorepo pnpm. Módulos futuros: identidade, tenancy, autorização, catálogo, compras, estoque, vendas, caixa, financeiro, fiscal, integrações, relatórios e alimentação. API controla preços e autorizações; efeitos externos usam outbox e idempotência. O console da plataforma terá sessão e fronteira próprias. Estes componentes ainda não existem.

Dependências: fundação → identidade e isolamento → interface e domínio → operação de alimentação → validação do piloto. Redis só entra com o primeiro job. Nenhum conector ou armazenamento externo foi configurado.
