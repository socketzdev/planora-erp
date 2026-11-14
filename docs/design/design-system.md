# Design system do Planora — Apple-inspired, verde e funcional

**Atualização HIG 14/11/2026:** leia a [adaptação prática do Apple Design Skill](apple-hig-2026.md), implementada para autenticação, Superadmin e Food. O design atual usa três folhas de estilo HIG importadas por último, com acento verde e suporte a mobile. Esta documentação descreve a direção; não substitui QA com screenshots.

**Direção em 14/11/2026.** O Planora é um produto próprio inspirado na clareza e nos padrões de interação da Apple, **não um clone**. O estilo combina superfícies brancas, hierarquia tipográfica, materiais leves exclusivamente na navegação, sombras sutis, cantos arredondados e verde claro da marca.

**Referência de engenharia:** [auditoria detalhada do frontend](../audits/2026-11-14-apple-frontend-review.md). Ela separa evidência de código e CI da validação visual em aparelho, ainda pendente.

## Paleta e tokens

| Papel | Token vigente | Valor de referência |
| --- | --- | --- |
| Primário Planora | `--planora-green` | `#77bf65` |
| Verde suave | `--planora-green-light` | `#a7df91` |
| Verde escuro de leitura | `--planora-green-deep` | `#276d33` |
| Texto do produto | `--planora-ink` | `#171c18` |
| Texto secundário | `--planora-muted` | `#6b746e` |
| Separador | `--planora-stroke` | `#e8eee7` |
| Fundo e cards | `--canvas`, `--surface` | `#ffffff` em telas claras |

A cor verde **não deve ser usada para transmitir tudo como sucesso**. Estados de erro, alerta, mesa ocupada ou fechamento pendente mantêm cores semânticas independentes. Não decorar números reais nem introduzir métricas inventadas.

### Escopo de temas

- **Global e autenticação**: `apps/web/src/style.css` + `styles/apple-foundation.css`, tokens `--planora-*`, `--ink`, `--accent` e superfícies brancas.
- **Superadmin**: `platform.css` importa `styles/platform/*.css` e usa principalmente `--p-*` **dentro de `.platform-layout`**; o tema escuro permanece opcional apenas nesse shell.
- **Food e garçom**: `food-dashboard.css` importa `styles/food/*.css`; `--apple-*`, `--fd-*`, `--radius-*` e sombras do Food são declarados **somente** em `.fd-app, .fd-access`, não em `:root`.
- As folhas `apple-food.css` e `apple-platform.css` definem os ajustes finais de marca e contraste de cada área sobre as bases herdadas. **Não** criar um terceiro `:root` para uma nova tela.
- Reduzir a duplicação de tokens antigos deve ocorrer gradualmente, com snapshots e regressões, em vez de alterar todas as regras de negócio junto com o CSS.

### Tipografia

Usar `--font-ui`: fontes do sistema em macOS/iOS com **Inter Variable** como fallback livre, já incluído no projeto. Não copiar ou distribuir arquivos proprietários da família SF Pro. Títulos têm tracking negativo moderado; corpo tem entrelinha confortável. Indicadores e valores monetários usam números tabulares quando apropriado. Metadados devem continuar legíveis em mobile e zoom.

## Layout, densidade e materiais

- Canvas branco, conteúdo com áreas de respiro, cards opacos e bordas discretas. Uma página densa pode ter controles compactos no desktop, mas não deve sacrificar o toque no celular.
- Priorizar espaçamentos consistentes, hierarquia por conteúdo, áreas de ação previsíveis e headings claras. Não usar material translúcido sobre tabelas, formulários ou modais críticos.
- Vidro discreto somente no **chrome** (sidebar/topbar/barra inferior) com `backdrop-filter: blur()` de **até 12px** nas folhas CSS; diálogos de busca e atendimento têm fundo opaco.
- Não usar blur pesado em aparelhos móveis, e respeitar `prefers-reduced-motion` e `prefers-reduced-transparency` quando aplicável.
- Toque: controles essenciais na media query `(pointer:coarse)` com pelo menos **44 × 44 CSS px**, inclusive ícones, áreas de mesa, abas, filtros e menus.
- Desktop: ações podem ser ligeiramente menores quando apropriado, mas sempre com foco visível.

## Componentes e navegação

- **Botão primário**: verde claro da marca com texto verde escuro (não usar branco de baixo contraste sobre `#a7df91`).
- **Botão secundário**: branco com borda sutil, feedback hover sem saltos grandes.
- **Campos**: borda neutra, fundo claro, rótulo persistente e `:focus-within` perceptível; nunca usar placeholder como único rótulo.
- **Ícones**: Phosphor nos workspaces; usar peso/tamanho consistente, com `aria-label` em ações apenas de ícone.
- **Modais**: superfícies sólidas, título, foco inicial, Escape, Tab contido, retorno de foco, status de erro e cuidado com safe areas. Checagem de cada modal em aparelho real ainda pendente.
- **Navegação**: skip links para conteúdo; `main` sem landmarks aninhados; menu mobile fecha com Escape e restaura o foco. Food usa `?secao=` com allowlist para permitir URLs diretas e Voltar/Avançar.
- **Painel do garçom**: mesas como tarefa principal e plano de controle reduzido; indicadores ativos devem seguir a seção real, não classe fixa.
- **Conteúdo condicional**: manter skeleton/erro/vazio com próximos passos claros; sem números demonstrativos apresentados como resultados de clientes.

## Acessibilidade e desempenho

A meta é **WCAG 2.2 AA** por fluxo, **não uma certificação comprovada**. Verificar contraste de texto e ícones nos temas, navegação exclusivamente pelo teclado, TalkBack/VoiceOver, zoom 200%, foco, estados aria, tamanhos de toque, leitura de números e tabelas com muitos registros.

`prefers-reduced-motion: reduce` deve funcionar em autenticação, Food e Superadmin (incluindo módulos lazy). Os painéis modais e de busca não precisam de blur para parecer premium. Imagens precisam de alt apropriado, compressão, dimensões estáveis e lazy load quando possível.

## Histórico de direção

A documentação inicial de 03/11/2026 citava azul do sistema como acento geral, blur de 28–48px e touch de 36–42px. Esses valores **não refletem a direção atual** de fundo branco + verde Planora + blur leve + alvos de 44px. A paleta Apple original permanece inspiração, não requisito de copiar cores ou recursos proprietários.

## Aceite visual ainda exigido

As alterações de código e os testes de regressão são apenas uma etapa. Antes de declarar o frontend **100% Apple e homologado**, registrar screenshots de login, recuperação, Superadmin, cadastro rápido, Food, PDV, mesas, comandas, fechamento, modais, erro, vazio, com permissão e sem permissão, em **320, 375, 430, 768, 1024 e 1440px**, com zoom, teclado e celulares físicos. Guardar resultados e correções vinculados à data e SHA testados.

## Correção da direção visual: White Edition (14/11/2026)

A intenção anterior de destacar cards inteiros com fundo verde foi substituída pelo requisito do produto: **canvas principal `#FFFFFF`, cartões `#FFFFFF`, painéis e modais `#FFFFFF`** em tema claro. A ação principal e elementos pontuais continuam verdes, com texto escuro adequado e contraste; alertas e estados de ocupação não dependem apenas da cor.

O CSS vigente foi ajustado *nos arquivos existentes* (`styles/food/hig-2026.css`, `styles/platform/hig-2026.css`, `styles/hig-auth-2026.css` e bases precedentes). Não criar mais um arquivo “override” ao fim da cascata. O Superadmin conserva seu tema escuro opcional.

As skills de [Emil Kowalski](https://github.com/emilkowalski/skills) estão versionadas em `.agents/skills/` e sob licença MIT. Elas orientam movimento, hierarquia e experiência mobile, sem criar novas dependências ou habilitar gestos desnecessários. A estratégia é progressiva, com regressões automatizadas e inspeção de browser antes de considerar uma área homologada.

### Planora AI e impressão térmica

O hero do Agent, a lista de conversas, a lateral de auditoria, as bolhas de chat, a fila de comandas e a prévia de impressão usam superfícies brancas, não grandes gradientes verdes. O verde continua em botões/ícones e em status semânticos pequenos. Entradas do Agent em ponteiros `coarse` são de 16px para evitar zoom ao focar no iOS; ações táteis essenciais ganham alvos de 44px.


### Apple White: operações e dispositivos móveis

- O canvas, cartões, indicadores comerciais e formulários operacionais usam branco puro no tema claro. Verde é reservado a chamadas para ação, ícones, foco, status e pequenos destaques.
- `styles/platform/white-surfaces.css` e `styles/food/white-surfaces.css` concentram a segunda passagem visual das áreas de operações, planos, reservas, caixa e delivery. São carregados por último para respeitar a ordem de cascata.
- Áreas de risco continuam comunicando o estado por texto, borda ou ícone; o tema escuro segue isolado e não recebe sobrescritas claras.
- Alvos móveis sensíveis recebem pelo menos 44 px e entradas de reserva recebem 48 px / fonte de 16 px para evitar zoom involuntário no Safari iOS.
- A aprovação visual final ainda exige testes com navegador real e capturas responsivas, além dos testes automatizados do repositório.


### Hierarquia e distribuição visual (passagem de organização)

O layout final prioriza **título, descrição, ação principal, indicadores e conteúdo detalhado**, com um ritmo consistente de 8/12/16/24/32 px. Os módulos Food e Superadmin incluem uma camada final e escopada de composição visual: `styles/food/visual-order.css` e `styles/platform/visual-order.css`. A intenção é eliminar layouts apertados e não acrescentar efeitos desnecessários.

- **Food:** visão geral organizada em Operação / Desempenho / Acompanhamento, quatro indicadores legíveis em desktop, dois até 380 px e um em telas menores; cards, grades de mesas, PDV, cardápio, delivery, reservas, caixa, formulários e configurações alinhados. O fluxo do garçom permanece com navegação nativa mobile e prioridade para a mesa e comanda.
- **Superadmin:** primeiro indicadores, depois empresas recentes e central de atenção (dados operacionais), seguidos por ecossistemas e prévia financeira ainda sem dados. Diretório, cadastro, provisionamento, operações, planos e contratos passam a seguir margens, gaps e grids coerentes.
- **Breakpoints de composição:** desktop amplo, intermediário (aprox. 900–1190 px), mobile até 700 px e aparelho compacto até 380 px. A grade deixa de tentar encaixar colunas demais; formulários passam de duas para uma coluna.
- **Cores:** branco puro no canvas e nos painéis em tema claro; verde restrito a foco, ícones, ações e status. As regras de Superadmin usam variáveis para respeitar o tema escuro.
- **Acessibilidade:** controles móveis com alvos de 44 px ou mais e entradas de 16 px; foco por teclado preservado; fluxo e dados reais não alterados.

A homologação visual precisa de screenshots e revisão por fluxo com 320, 375, 390, 430, 768, 1024 e 1440 px em navegador real; testes estáticos de CSS/JSX não substituem QA visual.
