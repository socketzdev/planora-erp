# Superadmin: dashboard e gestão de empresas

**Especificação:** `docs/specs/superadmin-dashboard-empresas.md`. A instrução direta do usuário substitui a seção de efeito vidro: não usar glassmorphism, transparências com desfoque ou backdrop-filter.

**Direção:** área de trabalho para a equipe Planora administrar a plataforma com serenidade e clareza. O tema preserva verde escuro, verde suave, fundo neutro e superfícies sólidas; a navegação agrupa departamentos e mantém disponíveis somente rotas reais. Indicadores sem fonte mostram seu estado verdadeiro, sem números ou gráficos fictícios.

**Tokens:** fundo `#f7f8f4`, superfície `#ffffff`, texto `#17221c`, secundário `#53645a`, linha `#dce5db`, destaque `#56755b`; espaçamento de 4/8 px, raios de 10 e 16 px, sem desfoque.

## Etapas

1. Reorganizar a navegação por departamentos com seções recolhíveis, permissões e rotas existentes; preservar busca, temas, foco móvel e acessibilidade.
2. Construir o dashboard com indicadores sem fonte identificados, estados vazios honestos, catálogo real, área de atenção e estrutura responsiva sem vidro.
3. Evoluir cadastro, autorização, auditoria e provisionamento de empresas em etapas verificáveis, com idempotência, convites e persistência antes de apresentar a operação como concluída. Planos, cobrança e integrações permanecem explícitos até terem fonte e execução reais.
4. Verificar build, lint, tipos, testes de API/web e integração em PostgreSQL isolado; inspecionar desktop e celular. Documentar o que está implementado e seus limites.

## Diretório inicial de empresas

- Criar permissão `platform.companies.read` para administrador da plataforma e administrador comercial; mudanças de política invalidam a prova MFA existente.
- Expor somente metadados de tenant/empresa por funções SQL limitadas, usando `planora_control` separado do runtime e sem acesso direto a tabelas ou colunas. Revalidar sessão, papel, geração MFA e permissões na mesma transação da consulta; o log nessa transação não é independente nem imutável.
- `GET /api/platform/companies` lista empresas com busca e paginação de servidor; `GET /api/platform/company-metrics` retorna somente a quantidade cadastrada. A API exige a permissão e a prova MFA.
- A interface apresenta somente dados reais e identifica campos e operações ainda ausentes. Ainda não oferece criação, planos, convites ou provisionamento; esses fluxos exigem etapas e auditoria próprias.
- Cobrir HTTP 401/403/428, pesquisa, paginação, credencial SQL sem privilégios diretos, usuário sem permissão, sessão revogada e alteração de concessões.

**Pontos de revisão:** perfis com permissões parciais; sessão expirada/MFA; navegação por teclado e mobile; ausência de dados ou serviço indisponível; atualização sem informação fictícia; isolamento entre tenants e reutilização de conexões antes de qualquer escrita.
