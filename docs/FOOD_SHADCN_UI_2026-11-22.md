# Planora Food · Renovação visual shadcn/ui

**Data:** 22/11/2026  
**Branch:** `design/food-shadcn-modern-ui-20261122`  
**Escopo:** apenas interfaces Food, com operações reais mantidas.

## Direção visual

- **100% white/light**, cinza neutro e verde suave só em ícones, estados ativos e detalhes. Não alterar o design do Superadmin.
- **shadcn/ui + Radix existentes:** Cards, Buttons, Badges, Select, Dialog, Separator, Skeleton e demais campos originais, sem bibliotecas novas.
- Topbar unificada em todos os cargos e navegação de proprietário com sidebar em desktop e bottom navigation em mobile.
- Contentores e grid com `min-w-0`, max-width adaptativa, cards de raio 20px, borders suaves, tipografia hierárquica e áreas de clique adequadas.
- Diálogos Radix preservam foco e fechamento. No mobile usam folha inferior com safe area e raio 26px. Bottom tabs se ocultam enquanto um campo está focado, para não encobrir teclado.
- **Estilos limitados ao Food** em `src/styles/food-mobile.css`. Antigos ~595 estilos específicos de iOS foram trocados por ~195 regras para viewport/safe-area, toque, folhas Radix e impressão. Não remover regras de impressão nem autorização da via não fiscal.

## Superfícies atualizadas

1. Workspace compartilhado: topbar, restaurante atual, troca de empresa, conta, logout, fallback shadcn Skeleton.
2. Proprietário/gerência: overview KPIs reais, ações rápidas, sidebar, mesas e comandas, carregamento e falhas, histórico e equipe.
3. Cadastros de categorias/produtos/mesas, pedidos e entrega, estoque e fichas, relatórios, impressão e caixas com cartões e ações shadcn consistentes.
4. Garçom: cards de mesas, botões de quantidade de 44px, barra inferior e status online/offline; preserve fila offline e idempotência.
5. Entregador: estados da entrega, abas em shadcn Buttons, confirmação e registro de falhas.
6. Caixa: indicadores financeiros, seleção de contas em shadcn Buttons, segmentos e operações; nenhuma integração bancária nova.
7. Componentes menores: divisão de contas, movimentação/estoque, histórico da comanda, editor de pedido offline e bairros de entrega.

## Não alterar

- Banco/migrações, licenças, isolamento por empresa, autenticação e permissões.
- Status de pedidos, tratamento de pagamentos, geração/controle de impressão, confirmação de entrega, filas offline, idempotência.
- Nenhum número fictício ou informação de lucro/banco.
- Não gerar imagens automaticamente para o produto.

## Verificação e pendências

- `tests/food-ui-shadcn.test.mjs`: contrato estrutural dos componentes shadcn e preservação das operações.
- `tests/e2e/food-operations.spec.ts`: teste novo de navegação, KPIs, largura 320–1024, folha Mais e componentes shadcn.
- Revisão estática: tags JSX/elementos shadcn e chaves CSS balanceadas, 12 verificações estruturais positivas.
- **Ainda é necessário executar** `npm ci && npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` em ambiente com dependências instaladas. Este ambiente não conseguiu obter o repositório por `git` devido a falha DNS (`Could not resolve host: github.com`).
- E2E mobile existentes cobrem folha de 26px, foco/input de 16px, controles de 44px e menus do dono/garçom/caixa/entregador. Inspecionar em navegador real antes de produção.

## Execução local

```bash
git pull origin main   # somente depois do merge da PR
npm ci
npm run dev:api
npm run dev           # segundo terminal
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```
