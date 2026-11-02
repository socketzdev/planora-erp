# Estado do Planora

## Fundação existente

O projeto contém monorepo pnpm, React/Vite, API Nest, PostgreSQL, migrações Drizzle, papéis distintos para migração e runtime, login por convite, recuperação de senha e sessões revogáveis. A base anterior foi publicada no GitHub e teve CI aprovado no commit `9815211beaac4232775007e57b7c2fe0dc246f8c`. A execução local usa dados sintéticos; integrações reais de SMTP e Google dependem de configuração externa.

## Superadmin — 02/11/2026

O console em `/app` exige sessão autenticada, papel ativo em `platform_administrator` e confirmação TOTP para a sessão atual. A prova expira após 15 minutos e é vinculada à sessão, à concessão do papel e à geração do fator. Mudanças, remoção ou reativação do fator e do papel invalidam a prova anterior. A API limita tentativas por conta, valida origem, limita corpos e usa IP encaminhado apenas pelo proxy explicitamente confiável. O fator em configuração não pode ter seu segredo substituído por uma segunda tentativa; pode ser retomado com a senha da conta. Recuperação de MFA ainda não está disponível.

O catálogo inicial em PostgreSQL contém Food, Beauty, Retail, Imob e Services, seus segmentos e módulos planejados, extraídos da especificação. O runtime tem somente leitura. A API valida o acesso em cada consulta. O console apresenta o catálogo, busca, navegação recolhível e temas claro/escuro; os indicadores e demais áreas ficam indisponíveis até existir implementação real. O catálogo não comprova que os módulos tenham sido desenvolvidos.

Um comando interativo, restrito a `NODE_ENV=development` e ao banco local `planora_dev`, cria a primeira conta administradora sem senha padrão e sem alterar contas existentes. A concessão para produção ainda não foi implementada.

A implementação ainda não contém sessão interna independente, RBAC granular, fluxo auditável de concessão e revogação de papéis, auditoria administrativa completa, recuperação de MFA, tenancy/RLS, empresas, planos, assinaturas, Asaas, faturamento, fiscal, suporte ou monitoramento real. A credencial de runtime ainda pode escrever em tabelas de identidade e sessão; sua segregação precisa ser reforçada antes de produção. O proxy deve sobrescrever o endereço de cliente e ser configurado conforme o README.

A especificação integral está em `docs/specs/superadmin-enterprise.md`; o plano da primeira entrega do catálogo está em `docs/superpowers/plans/2026-11-02-superadmin-foundation.md`. As fases seguintes devem começar por identidade interna, papéis/permissões, auditoria e isolamento de tenants antes de liberar operações sensíveis.
