# Superadmin Planora: console minimalista

> **HISTÓRICO / NÃO É O MAPA ATUAL DE COMPONENTES.** Este texto registra um design anterior e menciona `overview-panels.tsx`, que não existe na árvore atual. Para implementar leia [FRONTEND.md](FRONTEND.md), [FILE_MAP.md](FILE_MAP.md) e [DESIGN_SYSTEM_SUPERADMIN.md](DESIGN_SYSTEM_SUPERADMIN.md). A `main` atual foi validada após PR #122 em 2026-11-16.

A interface foi reconstruída para **não reutilizar o layout financeiro de referência**. A direção visual é Apple-inspired, branca, limpa, com acentos verdes pequenos e tipografia nítida.

## Componentes e estrutura

- `dashboard-shell.tsx`: navegação desktop/mobile, perfil e header usando Sidebar, Input, Sheet, DropdownMenu, Avatar, Badge, Separator e Button de `src/components/ui`.
- `dashboard.tsx`: estado de API, navegação, atualização e criação de empresas.
- `overview-panels.tsx`: Card / Progress / Tabs / Table / Select / Skeleton / Badge e Chart.
- `chart.tsx`: wrapper de ChartContainer / ChartTooltip / ChartTooltipContent com Recharts v3.
- `create-company-dialog.tsx`: Dialog ligado ao endpoint de criação já existente.

## Hierarquia visual

1. Cabeçalho compacto da plataforma.
2. Título editorial + saudação discreta + ação primária.
3. Bento de empresas com total em destaque (não dinheiro fictício), ativas e novas neste mês.
4. Gráfico de crescimento acumulado e painel da plataforma Food.
5. Tabela pesquisável das empresas recentes.

## Segurança e escopo

A reconstrução altera somente o frontend e a dependência de gráfico. Nenhuma autenticação é substituída. Os dados continuam vindos de `GET /api/admin/overview`, e a criação usa `POST /api/admin/companies`. Conta comum não pode acessar a API administrativa.

## Validação

Execute `npm install`, `npm run build`, `npm test`, teste login Superadmin, atualização, cadastro, pesquisa e responsividade. Em banco vazio, exibir estado vazio do gráfico sem inventar dados. Não confundir commits publicados com homologação de build ou validação visual.
