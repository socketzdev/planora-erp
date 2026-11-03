# Auditoria inicial — núcleo operacional SaaS

Referência: `docs/specs/nucleo-operacional-saas.md`. A instrução direta do usuário de manter o tema Planora sem efeito de vidro prevalece sobre a sugestão de vidro da seção 12.

## Evidências do repositório

- Monorepo pnpm com API TypeScript/NestJS, PostgreSQL e Drizzle; interface React/Vite. Node 24.18.0, pnpm 11.25.0 e PostgreSQL 18.6 foram identificados no ambiente local/CI.
- As migrações `0000` a `0027` criam autenticação, convite de conta, MFA, catálogo, permissões internas, tenant, empresa, filial, vínculos e políticas de leitura. O esquema Drizzle em `apps/api/src/database/schema.ts` ainda descreve somente `foundation_version`; as outras estruturas são SQL versionado, não modelos Drizzle completos.
- O Superadmin exige sessão, papel e MFA e dispõe de catálogo e diretório de empresas em leitura. O diretório usa credencial SQL de controle distinta, sem privilégios diretos às tabelas. Ainda não há criação, edição, detalhes cadastrais ou ciclo de vida empresarial pelo console.
- O convite atual cria identidade por e-mail e é de uso único, mas não cria vínculo, papel nem escopo de empresa. Não há worker, fila, estado de provisionamento, plano, assinatura, cobrança, adaptador Asaas nem armazenamento de arquivos.
- As leituras de tenant/empresa/filial usam RLS e contexto transacional; testes existentes cobrem acesso entre dois tenants e reuso de conexão. O runtime pode definir as variáveis de contexto por SQL arbitrário e ainda escreve em tabelas de identidade/sessão. Não existe isolamento demonstrado contra credencial comprometida ou para escritas, arquivos, filas e relatórios.
- A auditoria atual fica no mesmo PostgreSQL, pode ser alterada pelo proprietário e, no diretório, revertida junto à transação. Não é trilha independente ou imutável. MFA não tem recuperação operacional pronta.
- O ambiente local possui banco isolado de desenvolvimento e teste e credencial de controle configurada; SMTP e Asaas não têm todas as variáveis esperadas. Isso não prova disponibilidade ou indisponibilidade de serviços externos. Nenhuma credencial foi registrada neste relatório.
- A CI usa PostgreSQL próprio e roda build, lint, tipos, testes e integração. O checkout local não tem commits no `.git`; o histórico publicado está na branch GitHub `dashboard-superadmin`. Não reconstruir, limpar ou sobrescrever o checkout.

## Riscos de migração e decisões

1. Preservar dados e contas existentes. Acrescentar colunas/tabelas e migrações versionadas; não recriar bancos. Testar também migrações desde um banco vazio.
2. Um cadastro inicial deve ficar pendente e não permitir acesso operacional até haver provisionamento e vínculos reais. Nenhum convite atual deve ser reutilizado como se já concedesse acesso a um tenant.
3. Proteger escritas com sessão, MFA, permissão, origem, validação de entrada, idempotência e revalidação transacional. A credencial de leitura administrativa não deve, isoladamente, poder forjar a autorização de uma escrita.
4. Dados cadastrais pessoais não devem ser adicionados a tabelas que o runtime de tenant já consegue ler globalmente por acidente. Evitar dados sensíveis em logs e respostas amplas.
5. O desenho de cobrança deverá distinguir contrato, fatura e pagamento confirmado; documentação oficial e sandbox serão necessários na fase 6. Nenhuma cobrança real em testes.
6. A ausência de SMTP/Asaas, backup e infraestrutura homologados limita a comprovação ponta a ponta e a entrada em produção; desenvolver e testar o que não depende deles sem simular sucesso.

## Linha de base

`pnpm build`, `pnpm lint`, `pnpm typecheck` e `pnpm test` passaram em 02/11/2026; os testes unitários foram 20/20. `pnpm test:integration`, no banco local `planora_test` existente, passou com 12/12 testes, sem recriar o banco.
