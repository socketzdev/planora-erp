# Planora × Apple HIG: redesenho verde (14/11/2026)

> Implementação autoral baseada em **princípios** do repositório público [dickwu/apple-design-skill](https://github.com/dickwu/apple-design-skill). Esse projeto é um **skill de revisão** da interface, não um template de telas ou uma biblioteca React/CSS. Nenhum arquivo do skill, marca, símbolo ou fonte proprietária da Apple foi copiado para o Planora.

## Objetivo

O Planora precisa parecer um aplicativo maduro, não um conjunto de cartões gerados aleatoriamente. O design mantém a marca (`#77bf65` e `#a7df91`) e dá prioridade à legibilidade, confiança, navegação rápida e hierarquia; aplicações reais em Food, caixa, impressão e Superadmin não podem perder funcionalidades para ficar bonitas.

O frontend é **React + CSS web**, não SwiftUI. A HIG oferece padrões de interface que adaptamos ao navegador e a diferentes dispositivos, sem declarar o software um app iOS nativo.

## Decisões e rastreabilidade

| Diretriz consultada no skill | Como o Planora implementa | Evidência de código |
| --- | --- | --- |
| `references/hig/design-principles.md › Purpose, Familiarity, Craft` | Menos ruído, destaque para a tarefa atual, títulos claros e ações previsíveis | `hig-2026.css` de Food e Platform |
| `references/hig/layout.md › Visual hierarchy, Adaptability` | Sidebar no desktop, conteúdo em ordem de leitura e layout por largura útil | `styles/food/hig-2026.css`, `styles/platform/hig-2026.css` |
| `references/hig/liquid-glass.md › The two layers` | Cartões, tabelas e formulários sólidos; blur discreto só no chrome | `styles/food/hig-2026.css`, `styles/platform/hig-2026.css` |
| `references/hig/buttons.md › Best practices, Style` | Ação principal preenchida em verde; secundárias neutras; feedback de toque/foco | `styles/food/hig-2026.css`, `styles/platform/hig-2026.css` |
| `references/hig/sidebars.md › Best practices` | Grupos de navegação mais compactos, estado ativo visível, sidebar recolhível | `PlatformShell.tsx`, `FoodDashboard.tsx`, CSS novo |
| `references/hig/tab-bars.md › Best practices` | Barra inferior flutuante em Food mobile, labels e área ativa; 3 abas no modo garçom | `FoodDashboard.tsx`, `styles/food/hig-2026.css` |
| `references/hig/typography.md › Ensuring legibility` | Fonte de sistema / Inter livre, peso e tamanho em vez de arco-íris de cores | `style.css`, novas folhas de design |
| `references/hig/color.md › Best practices` | Acento verde Planora; ocupado, aguardando conta, falha e aviso com semântica própria | Variáveis `--hig-*`, `--apple-*`, `--p-*` |
| `references/hig/accessibility.md › Mobility, Vision` | Mobile com alvos de toque confortáveis, foco explícito e adaptação de contraste | `apple-foundation.css`, novas folhas `hig-2026.css` |
| `references/hig/search-fields.md › Best practices` | Busca de páginas acessível e consistente com app desktop | `PlatformShell.tsx`, `styles/platform/hig-2026.css` |
| `references/cross-platform.md › Vocabulary` | HIG traduzida para React, CSS, ARIA e media queries | Componentes TSX e CSS existentes |

Links de contexto geral: [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/), [skill original](https://github.com/dickwu/apple-design-skill), [review do frontend anterior](../audits/2026-11-14-apple-frontend-review.md).

## O que muda visualmente

### Autenticação: login, TOTP, convite, recuperação

- Uma peça de arte discreta no painel lateral e **formulário branco com hierarquia limpa**.
- Textos quase pretos, subtítulos cinza esverdeado e botão principal verde-claro com texto escuro.
- Campos de 54px, bordas suaves, foco verde visível e áreas de toque confortáveis.
- No celular, formulário ocupa o espaço com menos bordas/sombras; inputs com 16px para evitar zoom automático em iOS.
- **Fluxo de login por e-mail não foi modificado**; a futura migração por celular permanece assunto de autenticação, não de CSS.

### Superadmin desktop/mobile

- Sidebar de aproximadamente 252px, seções agrupadas e destaque de seleção legível.
- Toolbar de 68px, busca em fundo neutro, contorno mínimo, controles de 42px.
- Dashboard com ritmo de espaçamento e indicadores em superfícies brancas; somente primeiro indicador ganha verde suave.
- Uma chamada principal preenchida por grupo de ação, botões secundários neutros.
- Modais de empresa e busca permanecem opacos e adaptados à altura da tela.
- Modo escuro usa tokens específicos sem aplicar fundos brancos forçados às telas.

### Food desktop/garçom

- Sidebar compacta, conteúdo amplo, cards opacos e densidade de painel operacional.
- Métricas agrupadas com um único destaque, tipografia forte e mais respiro.
- Formulários com borda sutil e foco claramente demarcado.
- Mesas conservam a **semântica original** de ocupado, aguardando conta, limpeza e bloqueio, sem tornar tudo verde.
- Controles segmentados com seleção branca e agrupamento cinza; botões secundários neutros.
- Mobile recebe uma barra de tabs em formato de **dock flutuante** com safe-area; para garçom, exatamente três entradas (Mesas, IA, Menu).
- O fluxo de impressão continua exigindo a lógica de confirmação existente, sem inventar confirmação automática.

## Contratos de acessibilidade e qualidade

1. Todos os campos devem ter rótulo, estado de erro anunciado e foco visível, inclusive teclado e TalkBack/VoiceOver.
2. Conteúdo deve ampliar até zoom 200% sem corte de botões; controles de toque críticos devem se aproximar do padrão de 44×44pt.
3. Texto sobre verde claro usa tom escuro de contraste, nunca branco suave.
4. Sem reduzir opacidade de alertas, permissões ou mensagens de falha.
5. `prefers-reduced-transparency`, `prefers-contrast` e `prefers-reduced-motion` precisam ser observados quando suportados.
6. Design nunca introduz métricas fictícias, novos endpoints ou ações sem permissão.
7. Sem dependência de fontes proprietárias, símbolos comerciais ou scripts do skill remoto em runtime.

## Entrega de código

- Novo: `apps/web/src/styles/hig-auth-2026.css`
- Novo: `apps/web/src/styles/platform/hig-2026.css`
- Novo: `apps/web/src/styles/food/hig-2026.css`
- Importados por `apps/web/src/main.tsx`, `apps/web/src/platform.css` e `apps/web/src/food-dashboard.css`, respectivamente, após o legado para criar uma camada de design explícita sem reescrever domínios funcionais.
- Proteções: `apps/web/test/hig-2026-ui.test.mjs` (escopo, importação, cores, blur, mobile, dark mode, acessibilidade estrutural).

## Validação que ainda é necessária

**O repositório não fornece capturas das telas do Planora.** Esta implementação decorre de revisão de código e não pode ser apresentada como pixel-perfect, certificada pela Apple ou validada visualmente sem navegador.

Uma homologação visual exige executar login, Superadmin, criação de empresa, dashboard, Food, mesa, comanda, dividir conta, PDV, impressora e barra do garçom em 320/375/430/768/1024/1440px, tema dark, com leitor de tela e dados simulados. Conferir overflow, contraste computado, foco de modais, ordem dos controles e performance em dispositivo real.

**Critério de merge desta atualização:** CI do PR e do push, typecheck, build, testes Web/API/integration e restore isolado verdes no commit exato. **Critério de aceitação visual:** issue #80 com screenshots e observações reais.
