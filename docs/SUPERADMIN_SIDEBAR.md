# Sidebar oficial shadcn e dashboard compacto

> **HISTÓRICO / LAYOUT ANTERIOR.** Esta descrição inclui elementos/nomes de produto que foram removidos ou alterados. A sidebar atual está em `src/components/app-sidebar.tsx` e não exibe "Planora Food". Consulte [FRONTEND.md](FRONTEND.md), [FILE_MAP.md](FILE_MAP.md) e [DESIGN_SYSTEM_SUPERADMIN.md](DESIGN_SYSTEM_SUPERADMIN.md).

## Objetivo

Usar a **Sidebar real do shadcn/ui**, não uma aproximação artesanal. Evitar repetição de números enormes e excesso de espaço vertical em um painel com zero empresas.

## Componentes instalados

- `src/components/ui/sidebar.tsx`: implementação adaptada diretamente de `shadcn-ui/ui/apps/v4/registry/new-york-v4/ui/sidebar.tsx`, com `SidebarProvider`, `SidebarInset`, `SidebarTrigger`, `SidebarRail`, `SidebarMenuItem`, suporte a collapse e menu móvel
- `src/components/ui/sheet.tsx`: código da registry oficial para o drawer mobile
- `src/components/ui/tooltip.tsx`: tooltip oficial para navegação em modo ícone
- `src/hooks/use-mobile.ts`: hook oficial de breakpoint para a Sidebar
- `src/index.css`: tokens CSS oficiais de tema `--sidebar-*` com paleta Planora

## Composição

- Sidebar de 14.5rem no desktop, iconizada com 3rem no modo recolhido; controle no header.
- Header principal de 54px, sem breadcrumb extenso.
- Título da visão geral de 23–25px, não um hero gigante.
- Quatro métricas compactas em uma linha (duas colunas em telas menores).
- Linha central com gráfico em Card de ~180px e painel de Planora Food com Progress.
- Tabela shadcn com busca, Select de status e estado vazio reduzido.

## Dados e segurança

Sem alteração de APIs: `GET /api/admin/overview` e `POST /api/admin/companies`. Não exibir métricas inventadas. Sessões e RBAC continuam controlados pelo backend.

## Verificações

1. `npm install`, `npm run build`, `npm test`.
2. Menu recolhe e expande no trigger; atalhos Ctrl/Cmd+B e Ctrl/Cmd+K.
3. Navegação e Sheet mobile, sem múltiplas barras visíveis em telas normais.
4. Estado sem empresas, criação, atualização, pesquisa e filtros.
5. Compatibilidade em 360px, 768px, 1280px, 1600px.
