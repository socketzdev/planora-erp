## 22/11/2026 · Adicionar pedido por mesa

Ao abrir uma mesa, o proprietário/gerente pode lançar pedidos no sheet inferior de 90dvh. O editor oferece busca, categorias, produtos, quantidades, notas individuais e um resumo discreto mostrado apenas após selecionar itens; a revisão mostra mesa, cliente e total. Os botões de rodapé desaparecem durante a revisão para evitar controles duplicados. Rascunhos ficam em memória por mesa até o reload e o envio incerto pode ser retomado com a mesma chave idempotente. Alvos de toque são 44px e os inputs mantêm 16px para evitar zoom automático no iPhone. Testes em navegador móvel real ainda requerem execução.

## 22/11/2026 · Confirmação de Fechar Mesa no mobile

A ação **Fechar Mesa** aparece no menu de três pontos da mesa e no menu da comanda. O proprietário/gerente recebe uma confirmação em `SheetContent side="bottom"`, com área segura inferior, rolagem e botões de toque com altura mínima de 48px. Cancelar não encerra a comanda; o servidor só permite fechar após a quitação registrada. O compositor de novos pedidos permanece em sua própria folha com busca, quantidades, observações e confirmação antes de enviar.

# Planora · Aparência iPhone exclusivamente no mobile (21/11/2026)

## Planora Food · PR #176

A UI até 767 px segue o padrão de apps iOS com títulos grandes, superfícies agrupadas, controles arredondados e opacidade nas áreas de conteúdo. Cabeçalho e abas inferiores reservam a translucidez à navegação. A gerência abre Início, Pedidos, Mesas e Caixa na barra inferior. Cardápio, Estoque, Relatórios, Impressão, Histórico e Equipe ficam na folha Mais. No garçom, Mesas, Comanda e Pendentes aparecem tanto no painel online quanto na retomada offline. O caixa e o entregador usam controles segmentados nas listas.

Campos usam texto de 16 px para evitar ampliação automática ao editar. Botões e estados selecionados conservam rótulos, foco do teclado e área de toque. As folhas Radix usam altura disponível, rolagem própria e áreas seguras. A barra inferior se recolhe durante a edição. A interface desktop mantém os componentes e a navegação existentes.

Referências de implementação da Apple em [barras de aba](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [folhas](https://developer.apple.com/design/human-interface-guidelines/sheets), [áreas seguras](https://developer.apple.com/design/human-interface-guidelines/layout) e [controles de toque](https://developer.apple.com/design/tips/).

## Refinamento de navegação e superfícies mobile

Até 767 px, a barra inferior flutuante usa uma cápsula para destacar a aba ativa. O menu **Mais** mantém suas ações e grupos em uma folha que abre de baixo. Cabeçalho, aba inferior e folhas respeitam as áreas seguras. A barra inferior fica oculta durante digitação e reaparece ao sair do campo.

As telas administrativas usam títulos maiores e superfícies agrupadas. O acesso por e-mail ou WhatsApp usa um controle segmentado. Notificações, convites, área da empresa, cadastro e edição adotam as mesmas cores, bordas e espaçamentos. O acento verde do Planora identifica ações e seleção.

O visual segue as orientações de [materiais](https://developer.apple.com/design/human-interface-guidelines/materials), [tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [áreas seguras](https://developer.apple.com/design/human-interface-guidelines/layout) e [sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) da Apple. Os testes verificam folhas, alvos de toque, tipografia, navegação e o limite de 767 px.

## Atualização de responsividade e sino de notificações (PR #157)

A PR #156 foi integrada à `main` no commit `f557a8999e2edec89113adcc84f5381dbc145698`. A nova PR [#157](https://github.com/socketzdev/planora-erp/pull/157) parte desse commit, trabalha **somente em mobile** e permanece em revisão, sem merge.

**Problema observado no print:** o botão Atualizar tinha fundo redondo de vidro, enquanto o sino de notificações aparecia sem fundo. O sino utiliza `SheetTrigger asChild` (Radix), cujo `data-slot="sheet-trigger"` não era abrangido pelo seletor de estilo `[data-slot="button"]`. Adicionado seletor explícito `[data-planora-notification-bell]` ao mesmo gradiente do cabeçalho, com dimensões 44x44 px, borda fina e contorno no contador de não lidas.

**Ajustes responsivos feitos:** cabeçalho flexível e título de duas linhas em <=400px, marcação do nome da conta para não aparecer no avatar mobile na faixa 640–767px; indicadores do Superadmin/Relatórios/Financeiro em uma coluna <=359px; paginação de Empresas em três colunas e Financeiro com quebra apenas em <=480px; texto comprido e campos com min-width 0; cabeçalho de funcionários em duas linhas <=480px; conteúdo de cartões sem mínimo intrínseco que force scroll.

**Escopo e validação:** testes Playwright adicionados para sete rotas em 320/375/390/430/767px, incluindo largura do conteúdo e cabeçalho, estilo do sino e tenant em 320px. Testes estáticos reforçados. Não foi possível rodar npm/Playwright/CircleCI neste ambiente por falta de checkout e DNS; nenhuma homologação real em iPhone/Safari foi alegada. Não muda banco, segurança, módulos ou código servidor. O desktop >=768px mantém exatamente o visual anterior.

## Reformulação iPhone mais profunda · PR #157 (21/11/2026)

Ajustes adicionais realizados **somente até 767px**, mantendo o React/shadcn, rotas e operações de produção existentes:

- `MobileTabBar`: ícones com área de seleção própria, labels curtos, cinco destinos reais (incluindo “Mais”) e fundo flutuante translúcido, sem mosaico verde em cada tab.
- `src/styles/ios-mobile.css`: tokens de superfícies agrupadas (#f2f2f7 com cartões brancos), títulos de página maiores, separadores sutis, campos e segmentos com ergonomia iPhone. **Liquid Glass exclusivo de navegação/controles** e não aplicado indiscriminadamente em cartões.
- Páginas com escopo explícito `data-planora-ios-page`: Visão Geral, Empresas, Relatórios, Financeiro, Segurança, Integrações, Equipe e Detalhes da empresa. Login, convites administrativos, convites de empresa, gestão de equipe e tenant usam os mesmos padrões sem alterar a lógica de permissões.
- Dialogs Radix portaled passam a **bottom sheets** no celular; wizard de empresa tem altura fluida, largura total, cabeçalho/rodapé existentes e proteção de safe-area inferior. Ações e validação de formulário não foram modificadas.
- Notificações usam layout de caixa de entrada, seleção segmentada e sino com fundo igual ao refresh; “Mais” conserva a sidebar existente em grupos.
- Suporte a alvos de toque, foco visível, contraste ampliado, redução de transparência e animação; nenhum breakpoint desktop >=768px ganha estilos novos.

Referências consultadas (direção visual e técnica, sem novos pacotes instalados):
- Apple HIG [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons).
- shadcn/ui [Drawer responsivo](https://ui.shadcn.com/docs/components/radix/drawer).
- Skill público [Vercel Labs frontend-design](https://github.com/vercel-labs/agent-eval/blob/main/packages/playground/.agents/skills/frontend-design/SKILL.md) usado como checklist de acabamento e consistência, **não instalado no projeto**.

**Validação:** adicionados testes E2E de navegação agrupada, item selecionado na tab bar, dialog bottom sheet e inbox, incluindo verificações e screenshot no WebKit iPhone 15; regressões estáticas por página e acessibilidade. Verificações adicionais de código foram executadas na revisão, mas `npm ci`, build, Playwright e CircleCI **ainda não estão comprovados** por execução no SHA exato, pois o checkout do GitHub não tem DNS no runtime desta conversa. PR #157 permanece **DRAFT**, sem merge até gate válido.

## Tipografia unificada no iPhone (21/11/2026)

A fonte de **todos os textos do aplicativo web até 767px** passa a usar a pilha de sistema Apple `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, "Helvetica Neue", Arial, sans-serif`. No Safari de iPhone/macOS, `-apple-system` resolve para a **San Francisco (SF Pro)** do dispositivo; em outros aparelhos, `system-ui` usa a fonte nativa moderna instalada.

O token `--planora-ios-font` existe apenas dentro de `@media (max-width: 767px)`. A regra mobile de `body, body *` alcança cabeçalho, tab bar, cards, títulos, formulários, notificações e, sobretudo, **portais Radix** de select, dropdown e dialog que não são descendentes do AppShell. `code/pre/kbd/samp/.font-mono` preservam monoespaçamento com SF Mono como primeira opção Apple; isso melhora a leitura de IDs, códigos de recuperação e dados técnicos.

Nenhum arquivo proprietário de fonte Apple foi baixado, incorporado ou redistribuído; nenhuma biblioteca ou dependência nova. **PC >=768px mantém a tipografia original.** Tipografia não ativa automaticamente o suporte nativo do UIKit ao Dynamic Type, pois o Planora é um aplicativo web.

Regressões adicionadas: prova de escopo mobile e ausência de `@font-face` em `tests/ios-mobile-visual.test.mjs`; Playwright inspeciona as fontes computadas em login, shell, notificações, select portaled, wizard, e verifica a variável ausente em 1024px. Compatibilidade `webkit-iphone` verifica a fonte no motor Safari. **Testes escritos, mas sem execução de build/Playwright/CI confirmada neste ambiente.**

Referência: [Apple Human Interface Guidelines · Typography](https://developer.apple.com/design/human-interface-guidelines/typography).

## Cards KPI de Empresas: desktop igual ao Financeiro (21/11/2026)

Os KPIs de Empresas receberam classes responsivas `md:` para usar exatamente a linguagem de cards do Financeiro em desktop >=768px. O visual **mobile permanece como antes**: ícone à esquerda, rótulo e valor agrupados à direita, fonte iOS e cantos originais. É uma correção de apresentação isolada, sem alterar valores ou dados da API. Regressão visual/geométrica é preparada em Playwright para 390/1024/1440px, mas falta execução no navegador.

## Recriação do diretório de empresas com referência visual (21/11/2026)

O design específico de Empresas passa a usar a hierarquia aprovada no **segundo mockup**, sem copiar números artificiais ou CNPJs de exemplo. Os quatro indicadores apresentados são genuínos via `AdminOverview.summary`, inclusive contagem de workspaces preparados; para falta de API, exibir `—`, e não zero enganoso. A tabela desktop apresenta nomes/contatos/datas/status/estrutura e ações por ícone. Os cartões mobile apresentam conteúdo real em lista agrupada e botões de ação acessíveis, sem mudar a tabbar global.

Em 320–767px mantém a fonte de sistema iOS, controles com alvos de toque adequados, card e listagem em largura fluida. Ajustes de cor semântica diferenciam Ativar (verde) e Desativar (vermelho discreto). Em 768px+ permanece a tabela desktop e a sidebar do Planora. Não houve desenvolvimento Food, inclusão de lib ou alteração de autorização.

## Refinamento dos cartões de Empresas (21/11/2026)

A mesma tela Empresas agora usa toolbar consistente nas larguras mobile, filtros e exportação acessíveis, metadados de cadastro/ambiente em duas colunas a partir de 360px (uma em telas menores), quatro ações em grade com redistribuição quando WhatsApp não está disponível e um cabeçalho de empresa totalmente clicável para entrar nos detalhes. O desktop apresenta uma tabela refinada, sem substituir as colunas por cards, com scroll local quando necessário. Paginação tem próprio container sem ultrapassar a viewport. Os marcadores `data-planora-company-mobile-list`, `data-company-mobile-row` e `data-planora-company-desktop-table` foram mantidos para testes.

Regressões Playwright incluem 320/390/767/1024/1440px; as capturas só estarão disponíveis quando a suíte efetivamente executar na CircleCI. Não há alegação de homologação visual em iPhone físico.

## Decisão do produto

Pedido do proprietário: **somente visual de celular, com linguagem semelhante à do iOS/iPhone; não modificar o visual de PC**. O Planora continua um aplicativo web React, não um app nativo da Apple. O uso de referências iOS não declara associação, certificação ou produto oficial Apple.

## Limites técnicos

- Ativado **somente até 767px**. A detecção mobile do shadcn usa o mesmo breakpoint de 768px. Acima de 767px mantém sidebar desktop, header, fundo branco, zoom interno de 105%, densidade, funcionalidades e layout originais.
- Código mobile em `src/styles/ios-mobile.css`, importado por `src/index.css`; classes `max-md:`/ `md:hidden` nos componentes existentes. Nenhuma mudança em `server/`, banco, permissões, billing ou provisionamento.
- Na listagem de empresas, `CompaniesPage` mostra cartões agrupados com nome, status, contato, data, ambiente e ações reais **somente no mobile**. A tabela original de 740px foi mantida byte a byte para desktop; em celular não é mais necessário rolar essa tabela horizontalmente.
- Os controles mobile priorizam área de toque de 44px, a barra inferior se oculta durante foco em campos de texto (evita conflito com teclado) e existem alternativas para transparência reduzida e alto contraste.
- `src/components/mobile-tab-bar.tsx`: barra inferior flutuante, quatro destinos existentes (Início, Empresas, Relatórios, Financeiro) e **Mais** para abrir o menu original. As páginas Segurança, Equipe e Integrações continuam acessíveis pela sidebar original. Não são criadas rotas ou endpoints novos.
- Cabeçalho único responsivo: mesma instância do centro de notificações e do menu de usuário. Não duplicar polling ao esconder componentes.
- Tipografia do sistema (-apple-system e fallback), cards grouped, cinza iOS `#f5f5f7` no celular, acento verde do Planora, bordas suaves, entradas com 16px (evita zoom do Safari), alvos de toque >=44px nos controles de navegação, foco visível e respeito a `prefers-reduced-motion`.
- Safe areas do iPhone: `viewport-fit=cover`, `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)`. Sem inventar relógio, notch, Dynamic Island ou elementos do sistema iOS.
- Login, acesso inicial às empresas, wizard e central de notificações recebem retoques somente no CSS mobile. Estados, dados reais, autenticação, permissões e fluxo de criação não mudam.

## Referências de design e skills pesquisadas

- [Apple Human Interface Guidelines: Designing for iOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios/)
- [Apple HIG: Layout e safe areas](https://developer.apple.com/design/human-interface-guidelines/layout)
- [Apple HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
- [Apple HIG: Accessibility e controles de toque](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- [Apple HIG: Liquid Glass e materiais](https://developer.apple.com/design/human-interface-guidelines/materials)
- [Apple UI Designer, skill de referência](https://github.com/heyman333/atelier-ui/blob/main/skills/apple-ui-designer/SKILL.md)
- [Apple Design para web, skill de referência](https://github.com/bowen31337/apple-design/blob/main/SKILL.md)
- [Vercel React e Web Design Guidelines](https://github.com/vercel-labs/agent-skills)

Essas skills servem como padrões de design, **não** como dependências instaladas no projeto.

## Auditoria adicional das referências oficiais (iOS 27)

A referência atual foi atualizada para **iOS 27, lançado em 14/09/2026**, com Liquid Glass refinado e novas diretrizes para barras de abas, menus e barras laterais. Esta implementação é uma **aproximação CSS em aplicativo web**, não a renderização nativa do material Apple.

- [Apple: novidades de design para iOS/iPadOS 27 (kit oficial)](https://developer.apple.com/design/whats-new/)
- [Apple WWDC26: Modernize your UIKit app](https://developer.apple.com/videos/play/wwdc2026/278/)
- [Apple: tab bars e opção Mais](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
- [Apple: Liquid Glass e separação da camada de navegação](https://developer.apple.com/design/human-interface-guidelines/materials)

**Achados resolvidos:** o CSS anterior não alcançava os diálogos, seletores e menus portais do Radix porque são renderizados diretamente em `document.body`. `DialogContent` agora recebe `data-planora-ios-dialog`, e seletores móveis específicos estilizam seus inputs, folhas, fechamento e menus. A tela Segurança recebe linhas agrupadas de ajustes com ícones e setas em um componente **só mobile**; a navegação original desktop foi preservada textualmente. O menu **Mais** agora se apresenta como seções agrupadas no celular, ocultando o banner promocional da sidebar apenas nessa largura. Os switches seguem proporção do iOS (51x31px), os segmentos têm aparência nativa e o material translúcido fica concentrado nas camadas de navegação, com conteúdo opaco para preservar legibilidade.

Limitação funcional consciente: não imitar o status bar, Dynamic Island nem componentes privados do iOS. O efeito Liquid Glass real é implementado pelo sistema operacional; o navegador só consegue aproximar transparência, desfoque e hierarquia.

## Verificação e aprovação

Verificação suplementar inicial no conector: **27/27 contratos de código passaram** (leitura e comparação estática, não execução de runtime), incluindo igualdade byte a byte do markup da tabela desktop anterior e nova. Novo teste estático em `tests/ios-mobile-visual.test.mjs` e Playwright em `tests/e2e/ios-mobile.spec.ts` para 320, 375, 390, 430, 768, 1024 e 1440px. Verificam navegação por teclado/toque, safe area, largura sem overflow, menu More, acessibilidade e zoom inalterado no desktop.

**Os testes foram escritos, não alegados verdes.** Ainda faltam `npm ci`, `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`, comparações visuais por screenshots e CircleCI `planora-ci` no HEAD exato. Não declarar homologação nem produção sem isso. Proteger o desktop com comparação visual a 1440px e testar em Safari iPhone real quando possível.

### Refinamento da revisão

- Células da listagem de empresas no celular substituídas visualmente por grupos, mantendo nome, telefone, data, status, ambiente, acesso a detalhes, WhatsApp, editar, estrutura e ativar/desativar. Desktop permanece com sua tabela original.
- Ocultação visual da tabbar quando o teclado está ativado por foco; tocabilidade de 44px em controles principais, respeito a transparência reduzida/contraste ampliado e remoção de um filtro GPU redundante.
- Cor da barra do navegador configurada com metatags `theme-color` por media query (branco para 768px+, cinza-claro para até 767px).
- Testes de rotas corrigidos na auditoria. Sem browser/compilação da PR disponíveis neste ambiente: **não confundir verificação estática com homologação**.

### Verificação ampliada da fidelidade (iOS 27)

Após os ajustes de portais, listas e controles, foram executadas **52/52 verificações estáticas** via GitHub conectado. Escopo: imports e data attributes, presença da navegação original, marcadores mobile, quatro media queries todas abaixo de 768px, controles de toque, modais portais e safe areas, menu Mais, testes escritos, diferenciação das cores e transparência. Os trechos completos de markup da tabela de Empresas e da navegação de Segurança do desktop foram comparados com `main` e ficaram byte a byte iguais, desconsiderando apenas a classe responsiva necessária para esconder o nav desktop no celular.

**Não foram executados testes de runtime.** Git clone no ambiente local não resolve github.com, o projeto privado não está ligado ao projeto Vercel disponível e a API de status de CI do GitHub devolve 403. Não há evidência de `npm run build`, Playwright ou visual real Safari nesta branch. Deixar a PR em draft até execução da CircleCI e do navegador. As 52 verificações são revisão estática de código, não 52 casos automatizados de navegador.


### Auditoria corretiva da PR #156 (21/11/2026)

Defeitos comprovados por inspeção do código e corrigidos nesta branch:

1. **Barra inferior invisível ainda clicável/focalizável:** ao focar `input`/`textarea`, a regra anterior aplicava `opacity:0` e `pointer-events:none` ao `<nav>`, mas o filho tinha `pointer-events:auto`. Isso podia criar uma região de cliques invisíveis sobre o conteúdo e não removia botões da ordem de foco. Adicionado `visibility:hidden` ao nav durante foco e uma regressão Playwright para garantir que fique oculto e reapareça no blur.
2. **“Mais” sem controle explícito de fechar no iPhone:** o `SheetContent` padrão oculta seu botão de fechar na sidebar. Adicionado botão “Fechar menu” de 44px apenas mobile, sem mudança no menu desktop. Teste verifica fechamento pelo botão e por Escape.
3. **Fechar notificações com alvo pequeno:** o `SheetPrimitive.Close` tinha apenas SVG de 16px sem dimensão de clique. Estilo móvel agora proporciona alvo 44 × 44px; teste confere tamanho e fechamento.
4. **Alguns botões de ícone grandes não tinham largura mínima de 44px:** seletor mobile foi estendido a `data-size="icon-lg"`.
5. **Cobertura não exercitava ações reais dos cartões de empresas:** acrescentado teste de integração E2E em viewport 390px com empresa sintética, finalização do wizard, pesquisa, visualização de estrutura, desativação e navegação para detalhes. Corrigida a expressão regular de rota usada no teste e normalizada a serialização de `DOMRect` dos alvos de toque.

**Tipo de evidência:** correções e testes foram **salvos e revistos no GitHub**, mas execução real de `npm test`/`npm run test:e2e`/WebKit e CI permanece pendente por bloqueios relatados abaixo. Não confundir com bugs reproduzidos em Safari físico.

### Homologação executável adicionada à CircleCI

A configuração **já existente** de `planora-ci` executa `npm ci`, `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e` e `npm run test:compat`. Os scripts não foram removidos ou substituídos.

- `playwright.compat.config.ts` inclui agora **`webkit-iphone` (Playwright `devices["iPhone 15"]`)**, além de Chromium, Firefox e WebKit desktop e Pixel 7 no Chrome.
- `browser-compat.spec.ts` verifica no iPhone/WebKit barra de vidro, posição na viewport, alvos de toque de 44px, navegação e listas agrupadas, e captura `webkit-iphone-companies.png` e `webkit-iphone-security.png`.
- `ios-mobile.spec.ts` captura seis cenas complementares a 390px Chromium e 1440px desktop: Início, Empresas, Segurança, wizard de criação e os dois correspondentes desktop. Usa os usuários artificiais da suíte, não clientes reais.
- As capturas são anexadas com `testInfo.attach` aos resultados Playwright; a CircleCI já faz `store_artifacts` de `test-results` e `playwright-report` no job `planora-quality`. Abrir o job do commit, conferir a execução e inspecionar as imagens. **Arquivos de captura só existem depois de um run que realmente alcance esses testes.**
- Critérios de aprovação: mesmos recursos de produção, visual iPhone consistente em WebKit, nenhuma rolagem horizontal indevida, modal seguro ao abrir e fechar, tabs e ações funcionais, telas desktop 768/1024/1440 sem diferenças visuais regressivas, build/lint e CircleCI verdes **no mesmo SHA**.

**Bloqueios do ambiente desta revisão:** `git ls-remote` falhou por falta de DNS para `github.com` (não há checkout privado local), o Vercel Sandbox respondeu HTTP 402 por cota Hobby esgotada até 01/12/2026, e a API de status/check-runs do GitHub respondeu HTTP 403 por permissão da integração. A CircleCI exige autenticação via token no seu endpoint privado e não há conector conectado para ela. Esses bloqueios impedem afirmar que o build e os testes de navegador rodaram. A PR permanece draft; **não foi feito merge**.

