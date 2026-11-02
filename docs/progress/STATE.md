# Estado do Planora

## Fundação existente

O projeto contém monorepo pnpm, React/Vite, API Nest, PostgreSQL, migrações Drizzle, papéis distintos para migração e runtime, login por convite, recuperação de senha e sessões revogáveis. A base anterior foi publicada no GitHub e teve CI aprovado no commit `9815211beaac4232775007e57b7c2fe0dc246f8c`. A execução local usa dados sintéticos; integrações reais de SMTP e Google dependem de configuração externa.

## Superadmin — 02/11/2026

O console em `/app` exige sessão autenticada, papel ativo em `platform_administrator`, permissão explícita para o recurso solicitado e confirmação TOTP para a sessão atual. A prova expira após 15 minutos e é vinculada à sessão, à concessão do papel e à geração do fator. Mudanças, remoção ou reativação do fator e do papel invalidam a prova anterior. A API limita tentativas por conta, valida origem, limita corpos e usa IP encaminhado apenas pelo proxy explicitamente confiável. O fator em configuração não pode ter seu segredo substituído por uma segunda tentativa; pode ser retomado com a senha da conta. Recuperação de MFA ainda não está disponível.

Papéis internos e duas permissões de leitura foram cadastrados no banco. Atribuições e políticas invalidam a prova MFA quando mudam; um registro técnico registra a conexão de banco e a justificativa disponível. Uma fotografia consistente agrupa as definições e atribuições existentes, sem atribuir autoria histórica. O papel Root de recuperação não recebe acesso cotidiano. A migração dessa fotografia exige isolamento `READ COMMITTED` e falha sem espera se houver escrita simultânea nas tabelas de acesso; nesse caso, deve ser executada novamente após a transação concorrente terminar.

O catálogo inicial em PostgreSQL contém Food, Beauty, Retail, Imob e Services, seus segmentos e módulos planejados, extraídos da especificação. O runtime tem somente leitura. A API valida o acesso em cada consulta. O console apresenta o catálogo, busca, navegação recolhível e temas claro/escuro; os indicadores e demais áreas ficam indisponíveis até existir implementação real. O catálogo não comprova que os módulos tenham sido desenvolvidos.

Um comando interativo, restrito a `NODE_ENV=development` e ao banco local `planora_dev`, cria a primeira conta administradora sem senha padrão e sem alterar contas existentes. A concessão para produção ainda não foi implementada.

Uma fundação inicial de tenants, empresas, unidades, memberships e escopos explícitos oferece leituras autenticadas com RLS, chaves compostas e contexto local à transação. A API valida o papel de banco, falha fechada sem contexto e disponibiliza paginação; testes A/B cobrem escopos distintos, suspensão e reuso de conexão. Ainda não há interface, criação de clientes, gestão de vínculos ou escritas de negócio. A credencial runtime pode forjar as variáveis de contexto se for comprometida ou se houver SQL arbitrário: a RLS atual não é uma barreira contra esses cenários.

A implementação ainda não contém sessão interna independente, gerenciamento de papéis pela interface, fluxo de concessão com identificação e aprovação de um operador humano, auditoria administrativa completa e imutável, recuperação de MFA, provisionamento de clientes, planos, assinaturas, Asaas, faturamento, fiscal, suporte ou monitoramento real. A credencial de runtime ainda pode escrever em tabelas de identidade e sessão; sua segregação precisa ser reforçada antes de produção. O proprietário do banco pode alterar ou apagar a auditoria técnica, portanto ela não é uma trilha independente. A autorização de leituras é verificada no início da requisição; uma leitura já iniciada pode terminar após revogação concorrente. O proxy deve sobrescrever o endereço de cliente e ser configurado conforme o README.

A especificação integral está em `docs/specs/superadmin-enterprise.md`; o plano da primeira entrega do catálogo está em `docs/superpowers/plans/2026-11-02-superadmin-foundation.md`. As fases seguintes devem começar por identidade interna, papéis/permissões, auditoria e isolamento de tenants antes de liberar operações sensíveis.
