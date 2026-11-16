# Planora Superadmin — UI v4

## Fontes e princípios

- Anthropic, `skills/frontend-design/SKILL.md`: evitar grid de cards repetidos, decoração sem função, rótulos em caixa alta, microtipografia, e avaliar renderização real.
- nextlevelbuilder, `ui-ux-pro-max-skill` (skill `ui-ux-pro-max/SKILL.md` e tabela de produtos/UX): SaaS B2B deve favorecer informação acionável, navegação acessível, densidade apropriada e contraste WCAG.
- shadcn/ui local: usar os componentes do repositório e variáveis semânticas da camada Tailwind; não reconstruir controles de acessibilidade na mão.

## Brief operacional

Superadmin da Planora administra os registros de empresas, independentemente da apresentação de produtos específicos na interface. Ele precisa saber quantas empresas existem, quantas estão ativas, quando foram criadas e como abrir o cadastro. Não existem receitas, faturamento ou transações na API atual; não inventar números financeiros.

## Design system

- Base: `#FFFFFF` (fundo principal), `#FAFCFA` (superfícies de apoio).
- Texto: `#15251B` (principal), `#51665A` (secundário, contraste funcional).
- Divisores: `#E5ECE7` (borda discreta).
- Verde Planora: `#168451` (ação principal) e `#E4F3E9` (feedback suave).
- Tipografia: system UI com prioridade para fontes nativas e escala de 12px (metadados) a 30px (título). Evitar corpo de 10px.
- Layout: sidebar oficial shadcn, header 56px, coluna fluida, uma área de scroll; bloco de KPIs assimétrico e gráfico real. Nada de moldura ao redor da página.

## Hierarquia de informação

1. Saudação + comando Criar empresa (sempre visível).
2. Número principal de empresas em uma única área suavemente verde; ao lado ficam empresas ativas e novos cadastros.
3. Crescimento com Tabs (6/12 meses), ChartContainer + tooltip; estado vazio curto, sem simular dados.
4. Empresas recentes e atividade de cadastro, sem cards promocionais de produtos.
5. Tabela shadcn com estado vazio compacto e pesquisa.

## Acessibilidade e QA

- Sidebar via SidebarProvider, SidebarInset, SidebarTrigger, SidebarRail e SidebarMenuButton.
- Cards, badges, tabelas, tabs, inputs e botões importados de `@/components/ui`.
- Mínimo 12px para metadados, 13px ou mais para itens essenciais.
- Controles com rótulos, foco visível, scroll horizontal controlado em tabelas, contraste mínimo 4.5:1 para conteúdo.
- Testar visualmente 390px, 768px e 1440px; validar `npm run build`, estados com zero e com dados, abertura do modal, navegação e distribuição responsiva.

## Exclusões

- Sem cards com dinheiro, faturamento ou transações fictícias.
- Sem onboarding gigantesco ocupando o dashboard.
- Sem mudar autenticação ou lógica de backend na refatoração visual.
