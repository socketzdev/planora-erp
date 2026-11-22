# Planora Food · Redesign estrutural do frontend

Data: 22 de novembro de 2026  
Branch: `redesign/food-ux-shadcn-shell-20261122`  
Escopo: **UI Food do dono/gerência e padrões compartilhados**. Não modifica a API nem dados persistidos. Continuação e correção da direção de UI da PR #181.

## Por que a abordagem anterior não funcionou

A PR #181 aplicou cores, bordas arredondadas e shadcn a componentes já desorganizados. A navegação desktop era um Card com botões, sem o estado e o comportamento de Sidebar. A visão geral tinha apenas totais e ações genéricas; não mostrava os pedidos mais recentes. Os cadastros de Cardápio, Pedidos e Estoque ocupavam colunas enormes o tempo todo. As regras visuais eram inconsistentes e o verde aparecia até em superfícies neutras. A solução não é mais uma camada de CSS, mas organizar a experiência de trabalho.

## Estrutura que foi implementada

- **shadcn Sidebar oficial**: `SidebarProvider → Sidebar / SidebarMenu / SidebarMenuButton + SidebarInset`. Colapso para ícones, atalho Ctrl/Cmd+B, rolagem adequada, barra fixa abaixo da topbar de 64 px, categorias Operação/Administração e foco visível.
- **Mobile**: 4 abas principais e **Mais** em um `Sheet` com Radix, foco controlado e acesso a todas as 10 seções. Abas fixas com safe area, ocultas quando um editor em Sheet está aberto ou um campo principal está focado.
- **Topbar compartilhada**: marca compacta, restaurante atual, troca de empresa quando houver, Conta e Sair. Sem selo repetitivo de cargo e sem banners de enfeite.
- **Visão geral**: quatro indicadores do snapshot real (pedidos em 24h, mesas ocupadas, comandas abertas, fila de impressão), até cinco pedidos recentes reais com valor e estado, mesas ativas com duração e atalhos para Pedidos/Mesas/Caixa. Não inventar receita, lucro ou notificações.
- **Cardápio**: Listagem filtrável por categoria, tabela shadcn em desktop, linha compacta em mobile. Novo produto e categorias em Sheets separados com formulários acessíveis e a mesma API de criação.
- **Mesas**: o formulário de cadastro foi substituído pelo botão **Nova mesa** e um Sheet. Cartões de mesa neutros, com estado textual, abertura de comanda e encerramento preservados.
- **Pedidos/Delivery**: lista operacional ocupa a largura útil, criação de entrega e configuração de bairros abrem em Sheets. Confirmações de ações continuam usando Dialog e idempotência existente.
- **Estoque**: a consulta de ingredientes e movimentações ocupa a área principal; cadastro e fichas técnicas saem da coluna fixa e entram em Sheets. Produção, contagem, entradas e saídas mantêm os endpoints e validações existentes.
- **Outros papéis e telas**: Caixa, Relatórios, Impressão, Garçom e Entregador adotam bordas neutras, raios menores e design tokens shadcn, sem mudar handlers nem lógica de segurança.
- **Tokens**: isolados em `[data-planora-food]`. O Superadmin e o restante do ERP mantêm o próprio tema. A CSS de impressão não foi removida.

## Revisão / homologação

Verificações estáticas previstas na PR:
- Presença de SidebarProvider, SidebarMenuButton, SidebarInset e mobile Sheet.
- Preservação de `foodClient.snapshot`, pedidos/mesa/caixa/estoque e comportamentos de impressão.
- Nenhuma modificação em server/migrações/auth.
- Tags JSX, imports e chaves CSS em equilíbrio.
- Node tests: `npm run test` (inclui `tests/food-ui-shadcn.test.mjs`).
- TypeScript/build: `npm run typecheck && npm run lint && npm run build`.
- Playwright: `npm run test:e2e`, principalmente telas 320/375/390/430/768/1024, dialogs e focus-trap.

**Limite:** o terminal deste ambiente não consegue clonar o repositório privado por DNS. Não foi possível instalar dependências nem executar a aplicação ou screenshots, build e Playwright. A PR deve permanecer em revisão até esses testes executarem no ambiente do repositório. Não descrever como homologado.

## Teste manual mínimo após atualização

1. Entrar com conta de proprietário no Food e verificar Sidebar expandida/recolhida, navegação mobile e 10 seções.
2. Conferir KPIs com os números reais, navegar para pedidos e comandas, sem mensagens de erro.
3. Abrir/fechar Sheets de categorias, produto, mesas, delivery, bairros, ingrediente e ficha técnica, sem salvamentos involuntários.
4. Validar confirmação real de criação de item e mesa, abertura/encerramento de comanda, pedidos, recebimento de caixa e impressão física.
5. Com garçom, testar rascunhos offline/retomada. Com entregador, testar confirmação e falha. Testar quem possui licença somente leitura.
6. Testar largura 320px e teclado mobile; nenhum botão deve sumir atrás da navegação inferior ou gerar overflow horizontal.

A mudança visual não concede permissões extras, não altera fonte de dados, não marca pagamentos automaticamente, nem gera notas fiscais.
