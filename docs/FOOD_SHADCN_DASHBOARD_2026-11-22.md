# Planora Food · Dashboard shadcn/ui genuíno
**Data:** 22/11/2026  
**Branch:** `fix/food-genuine-shadcn-dashboard-20261122`

## Erro de direção corrigido

As últimas alterações criaram um cabeçalho independente acima da sidebar, estilos CSS de posicionamento forçados, cards genéricos, abas que só imitavam Tabs e várias áreas com nomes/avisos repetidos. Instalar shadcn/ui e usar classes `rounded-xl` **não garante** o padrão do dashboard do shadcn.

## Estrutura desta revisão

- Proprietário/gerência: `SidebarProvider → Sidebar (SidebarHeader, SidebarContent, SidebarFooter, SidebarRail) → SidebarInset`, com **único cabeçalho real dentro de SidebarInset**. Sidebar com marca, empresa, grupos de navegação e conta; colapsa em desktop. Rodapé de usuário é um DropdownMenu Radix.
- Mobile: header compacto com marca, acesso à conta e seção atual. Navegação inferior mantém quatro itens e abre `Sheet` para as demais seções. Respeita safe-area e controles com foco.
- Dashboard: `Card` com números do snapshot real, `Table` shadcn para pedidos recentes desktop (lista compacta no mobile) e `Progress` shadcn para taxa real de ocupação. Não cria gráfico temporal de dados indisponíveis nem inventa receitas.
- Caixa e entregador: `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` reais, em vez de botões que imitam abas. Mesmos handlers e operações.
- Caixa embutido no painel do dono não duplica título e nome da empresa. O caixa independente mantém seu cabeçalho próprio.
- Tokens completos de shadcn `--background`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--border`, `--input`, `--ring` e sidebar, **somente sob `[data-planora-food]`**. Remove offset antigo `top:64px` da sidebar fixa.
- Sem mudanças de API, autenticação, permissões, banco, auditoria, impressão, estoques, pagamentos ou fila offline.

## Verificação

- `tests/food-ui-shadcn.test.mjs`: contratos de componentes, nova árvore, tokens e preservação dos handlers.
- `tests/e2e/food-operations.spec.ts`: cabeçalho único, sidebar desktop, menu mobile 26px, responsividade e acessibilidade Radix Tabs para Caixa/Entregas.
- **Limite atual**: revisão de fontes e testes estruturais não substituem `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` e Playwright real. Eles **não rodaram** neste ambiente porque o terminal não tem acesso de rede ao GitHub privado, e não há pré-visualização autenticada da aplicação para screenshot. Não mesclar na main antes de executar os testes.

## Referência de implementação
https://ui.shadcn.com/blocks/dashboard (`dashboard-01`) e https://ui.shadcn.com/docs/components/radix/sidebar.
