# Arquitetura proposta

Monólito modular: React/Vite para operação, API NestJS, PostgreSQL, contratos compartilhados e worker quando houver processamento assíncrono. Monorepo pnpm. Módulos futuros: identidade, tenancy, autorização, catálogo, compras, estoque, vendas, caixa, financeiro, fiscal, integrações, relatórios e alimentação. API controla preços e autorizações; efeitos externos usam outbox e idempotência. O console da plataforma terá sessão e fronteira próprias. Estes componentes ainda não existem.

Dependências: fundação → identidade e isolamento → interface e domínio → operação de alimentação → validação do piloto. Redis só entra com o primeiro job. Nenhum conector ou armazenamento externo foi configurado.
