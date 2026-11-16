# Dashboard Efferd 3 · Planora White

> **HISTÓRICO DE INTEGRAÇÃO VISUAL, NÃO UM GUIA DE REINSTALAÇÃO.** Não reaplique automaticamente a CLI de Efferd ou `shadcn` sobre a base atual, pois ela já está personalizada. A atividade do dashboard hoje é baseada em eventos `admin_audit`, não apenas criação. Fonte atual: [FRONTEND.md](FRONTEND.md) e [DESIGN_SYSTEM_SUPERADMIN.md](DESIGN_SYSTEM_SUPERADMIN.md).

## Fonte da interface
Bloco oficial: https://efferd.com/view/dashboard-3

Instalação executada no ambiente isolado:
\`\`\`sh
npx skills add shadcn/ui --yes
npx shadcn@latest add @efferd/dashboard-3 --yes
\`\`\`
A CLI registrou 41 arquivos criados, incluindo \`@efferd/app-shell-3\`, \`@efferd/indicator\`, \`@efferd/formater\` e as dependências padrão shadcn.

\`components.json\` preserva \`style: "radix-nova"\` e adiciona:
\`\`\`json
{"registries":{"@efferd":"https://efferd.com/r/{style}/{name}.json"}}
\`\`\`

## Adaptação de produto
O dashboard 3 original é um painel de atendimento ao cliente. Os arquivos foram instalados como base e adaptados para o Superadmin Planora em português.

- Sidebar (app-shell-3): Planora, grupos Visão geral, Negócios, Sistema e Suporte; ação Criar empresa, pesquisa e atalhos nativos da Sidebar.
- Quatro cards de métricas: Total, ativas, inativas e novas no mês, usando somente \`GET /api/admin/overview\`.
- Gráficos: evolução total, situação de empresas, novas por mês e ritmo de cadastros. Todos usam dados reais do backend.
- Sem cards ou atalhos de produtos específicos no Superadmin; o espaço é usado pela tabela de empresas e pela atividade recente.
- Empresas recentes: tabela shadcn com nomes, contato, criação, status e pesquisa.
- Atividade recente: últimos eventos de criação de empresas extraídos dos registros reais.
- Modal Criar empresa e login continuam usando os endpoints seguros existentes.
- Tema branco como padrão permanente, sem dark automático.

## Garantias
Não são utilizadas conversas, tickets, CSAT, receitas ou equipe fictícios no ERP real. Em ambiente com zero empresas, os componentes mostram 0 ou estado sem dados, sem inventar métricas. Funcionalidades ainda não construídas são marcadas Em breve.

## Como testar
\`\`\`sh
git pull origin main
npm install
npm run build
npm test
npm run dev:api
npm run dev
\`\`\`
Teste o Superadmin no localhost (ou a prévia isolada com dados fictícios), incluindo sidebar recolhível, pesquisa, criação de empresas, filtros de gráfico e mobile. Confirme os logs do build antes de usar em produção.
