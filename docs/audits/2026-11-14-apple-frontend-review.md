# Planora · auditoria de frontend e direção Apple (14/11/2026)

**Referência inicial:** `main@d55bdd3808267514f7729a4d48bfc0fce359becc`.  
**Escopo:** `apps/web`, autenticação, Superadmin, Food, painel do garçom e controles compartilhados.  
**Matriz inspecionada por código:** 47 arquivos `.tsx` de interface e 36 folhas CSS, além do fluxo de importação, navegação, testes e ativos registrados na árvore GitHub.  
**Natureza da evidência:** revisão estática de fonte e CI; **não houve captura de telas ou operação do produto em Fedora/iOS/Android neste trabalho**. Não afirmar pixel-perfect Apple, conformidade WCAG ou UX homologada sem screenshots e teste em navegador real.

## 1. Objetivo do design system

**Apple-inspired, não clone de produto Apple:** conteúdo branco puro, tipografia nativa com Inter de fallback, espaçamentos ópticos, controles generosos, hierarquia por tamanho/peso, cards com separadores finos, verde do Planora como acento, estados semânticos reais e materiais translúcidos **somente em navegação**.

| Token | Direção |
|---|---|
| Marca / ações | `#77bf65` e verde claro `#a7df91` |
| Texto primário | quase preto/esverdeado `#171c18` |
| Texto secundário | `#6b746e`; respeitar contraste mínimo |
| Superfície | `#ffffff`; elevação por borda sutil e sombras leves |
| Destaque de navegação | fundo verde claro, texto verde escuro |
| Toque | pelo menos 44 × 44 CSS px em ações importantes de touch |
| Vidro | máximo 12px de `backdrop-filter:blur()` em CSS versionado; preferir superfícies sólidas para diálogos e conteúdo |
| Acessibilidade | `:focus-visible` nítido, skip links, estados aria verdadeiros, reduced-motion e landmarks |
| Responsividade | content-first, abas móveis acessíveis com safe areas, sem scroll horizontal de página inteira |
| Segurança visual | nunca mostrar dados fictícios como reais nem habilitar botões sem autorização |

**Não distribuir fontes proprietárias da Apple**. Em macOS e iOS as fontes do sistema são usadas; fora deles o arquivo Inter do próprio projeto é fallback.

## 2. Mapa de superfícies revisado

| Grupo | Áreas/arquivos representativos | Foco do exame |
|---|---|---|
| Autenticação | `main.tsx`, `style.css`, `apple-foundation.css` | login, TOTP, convite, redefinição, mensagens e campos |
| Superadmin: shell | `PlatformShell`, `PlatformDashboard`, `PlatformNavigation` | sidebar, busca, toolbar, tema, navegação móvel |
| Superadmin: negócio | `PlatformOverview`, `PlatformCompanies`, `PlatformCompanyCreate`, `PlatformCompanyDetails`, `PlatformPlans`, `PlatformContracts` | métricas, formulário, revisão e sucesso, empresas, planos, contratos |
| Superadmin: controles | `PlatformSessions`, `PlatformOperations`, `PlatformSections`, `PlatformAIPage`, `PlatformAIHandoff` | estados de segurança, lista, erro, detalhes, copiloto de leitura |
| Food: shell | `FoodDashboard`, `FoodDashboardUI`, `FoodOverviewPage`, `FoodTableElements` | desktop vs. garçom, barra inferior, mesas, estados de ocupação |
| Food: atendimento | `FoodMesasPage`, `FoodServiceActions`, `FoodPosPage`, `FoodOperationsPages`, `FoodCashShiftsPanel`, `FoodPartialReceiptsPanel` | modais e etapas de pagamento, comandas, PDV, caixa |
| Food: operação | `FoodCardapioPage`, `FoodEstoquePage`, `FoodRecipesPanel`, `FoodDeliveryPage`, `FoodReservationsPage`, `FoodClientesPage` | grades, formulários densos, eventos vazios, status |
| Food: terminal | `FoodPrintQueue`, `FoodTicketPreview`, `FoodLocalPrintPanel`, `FoodAutoPrintControl`, `FoodDeliveryLocalPrintPanel`, `FoodStaffPage` | fila de impressão, toque, confirmação e operador |
| Food: complementares | `FoodAIPage`, `FoodSettingsPage`, `FoodUnavailablePage`, `FoodPeopleShared` | leitura, configurações e estados indisponíveis |

`FoodKitchenPage` existe no repositório, mas **não está integrado ao menu da operação**; não reintroduzir KDS porque a decisão de produto é usar impressora de comandas.

## 3. Achados reproduzíveis pelo código e reparos

### P0: colisão global entre Food e outras rotas — CORRIGIDO

**Antes:** `styles/food/app-shell.css` e `styles/food/apple-food.css` atribuíam `--apple-*`, `--radius-*` e `--shadow-*` em `:root`, mesmo com importação lazy da área Food. Isso cria efeitos colaterais sobre autenticação e outros componentes que usam variáveis genéricas.

**Depois:** tokens Food são declarados em `.fd-app, .fd-access`. O app de Food e a tela seletora recebem o mesmo tema localmente, sem mexer na raiz global nem afetar o Superadmin.

### P1: blur pesado no chrome, busca e modais — CORRIGIDO

- `platform/search-and-accessibility.css`: busca usava 48px de blur, agora superfície opaca.
- `platform/account-and-responsive.css`: menu de conta usava 40px, agora 9px.
- `platform/shell-and-navigation.css` e `topbar-and-catalog.css`: chrome usava 28px, agora 9–10px.
- `food/table-service-modal.css`: atendimento usava 30px, agora superfície sólida.
- `food/app-shell.css`, `apple-food.css`, `company-access-and-responsive.css`, `apple-waiter-mobile.css`: blur reduzido para no máximo 9px nos casos de decoração.
- `apple-mobile-navigation.css`: sidebar móvel com 8px, mantendo borda e sombra leve.

**Impacto esperado:** aparência mais limpa e menos trabalho de composição de camadas. **Não** há benchmark de GPU/celular físico.

### P1: estado incorreto no menu inferior do garçom — CORRIGIDO

Em `FoodDashboard.tsx`, a aba "Mesas" tinha `className="is-active"` e `aria-current="page"` fixos. Ao abrir "Planora AI", as duas opções podiam parecer ativas. Agora a indicação segue `activeSection`.

### P1: navegação por teclado e landmarks — CORRIGIDO

- Superadmin era um `<main>` externo sem um landmark de conteúdo identificável. Agora há contêiner externo `<div>`, `<main id="platform-content-main" tabIndex={-1}>` e skip link visível ao receber foco.
- Food tem skip link para `<main id="food-content-main" tabIndex={-1}>`.
- Superadmin móvel devolve foco ao botão após fechar menu, intercepta Escape/Tab no drawer e torna conteúdo de fundo `inert` enquanto aberto.
- O menu da conta não suprime mais o anel de foco.
- Atalho de busca indica `Ctrl K` em Linux/Windows e `⌘ K` em macOS.

### P1: controles móveis e movimento — CORRIGIDO NO CHROME

- `apple-food.css`: o controle de áreas do garçom foi de 34px para 44px, e o botão de voltar no fluxo Food passou a 44px.
- `apple-foundation.css`: regra `pointer:coarse` para ações densas, navegação, ícones e controles segmentados, sem obrigar desktop a usar tamanhos gigantes.
- `apple-foundation.css`: `prefers-reduced-motion` cobre autenticação, Superadmin e Food, inclusive módulos carregados de forma lazy.
- CTA principal de autenticação: verde claro sólido, texto escuro legível, borda e sombra discretas.

### P1: navegação Food incompatível com Voltar/Avançar — CORRIGIDO

Antes, `navigate()` alterava apenas `useState`; o histórico do navegador não representava as áreas do Food. Agora `?secao=mesas` e outras seções documentáveis usam `history.pushState`, com `popstate`, query preservada e allowlist da navegação. Os testes de `food-navigation.test.mjs` cobrem URLs conhecidas, links diretos, parâmetros existentes e seções inválidas.

## 4. Dívida ainda aberta que não devemos disfarçar

| Prioridade | Limitação | Caminho de aceite |
|---|---|---|
| Alta | Sem QA visual autenticado da versão alterada | Capturar e comparar screenshots em 320/375/430/768/1024/1440px, modo escuro/claro, zoom 200% e com dados fictícios |
| Alta | Diálogos de pagamento, split, impressão e quick-create têm fluxos complexos | Testar abertura, foco, Escape, Tab, retorno de foco, confirmação/cancelamento, erros, telas pequenas e teclado real |
| Alta | Controle de permissões em UI depende do backend, não da aparência | Exercitar gerente/garçom/admin em contas A e B reais de staging; não inferir autorização pela UI |
| Alta | WhatsApp por celular ainda não é login ativo | Manter email/password atual até migrar com segurança segundo ADR 007 e issue #78; **não** pintar tela de celular que não autentica |
| Média | Tokens hardcoded espalhados nos 36 CSS | Em trabalho separado, migrar gradualmente para nomes semânticos e componentes reutilizáveis, mantendo folhas Food e Platform isoladas |
| Média | Páginas densas exigem revisão com conteúdo longo realista | Avaliar truncamento, quebra de números, seletor, tabela, rolagem horizontal, estados de erro/loading/empty |
| Média | `planora-verificacao.png` ~1.5MB na árvore GitHub | Converter para formato moderno e comparar peso e nitidez, sem descartar qualidade ou violar direitos de fontes/imagens |
| Média | Alguns subcontroles em CSS base continuam compactos no desktop | Conferir foco/44px em celulares físicos para cada etapa do caixa, filtros, estoque, CRM, reservas e impressora |
| Média | Arquivos grandes como `FoodMesasPage.tsx`, `PlatformCompanyCreate.tsx`, `PlatformShell.tsx` | Extrair componentes/estados gradualmente depois de testes de regressão e não reescrever funcionalidades cegamente |
| Média | Tema dark do Superadmin usa tokens próprios | Verificar contraste, cards, foco e formulários em browser real, não apenas presença de seletor CSS |
| Média | Sem perfis reais de Web Vitals | Medir LCP/INP/CLS, duração de interações, carregamento de imagens, custo do glass e bundle em hardware alvo |

**Não alterado nesta revisão:** regras de segurança/auth, identidade, banco, backend, impostos, pagamentos ou semântica financeira. O módulo IA continua somente leitura; nada de métricas falsas.

## 5. Testes adicionados

- `apps/web/test/apple-design-quality.test.mjs`: isolamento de variáveis CSS, teto de blur, skip links, landmarks, abas móveis, touch, redução de movimento.
- `apps/web/test/food-navigation.test.mjs`: URL direto, Voltar/Avançar, proteção de seção inválida e persistência de parâmetros.
- CI padrão: build Vite, typecheck TS, lint, testes Web/API, integração com Postgres e backup/restore isolado. **Referenciar o HEAD exato do PR para afirmar aprovação.**

**LIMITE:** testes de CSS por string e CI não substituem inspeção de pixels renderizados, contraste calculado, teste de leitor de tela ou prova de desempenho. Mesmo com CI 100% verde, a aceitação visual do design depende de captura real de cada fluxo.

## 6. Protocolo de homologação visual futura

1. Instalar a versão do PR ou `main` aprovada, em ambiente local/staging somente com dados fictícios; não utilizar cliente real.
2. Acessar login, verificação 2FA, convite, recuperação, Superadmin, criar/editar empresa, planos, contratos, operações, sessões, IA e modais.
3. Testar Food padrão e garçom isolado: visão geral, mesas, comanda, dividir/fechar conta, PDV, pedidos, impressões, produtos, estoque, clientes, reservas, entregas, caixa, funcionários, configurações e IA.
4. Capturar screenshots em desktop (1440, 1024 e 768), smartphone (430, 375 e 320) e zoom 200%; repetir em dark do Superadmin.
5. Conferir tipografia, contraste, alvos de toque, rolagem, responsividade, separadores, sombras, indicadores ativos e safe-area; registrar qualquer inconsistência com **caminho de arquivo e captura**.
6. Navegar somente por teclado, mouse e touch; validar tab order, Escape, foco visível, skip link, rotação, VoiceOver/TalkBack e `prefers-reduced-motion`.
7. Fazer smoke de erros reais da API e estados de dados: carregando, indisponível, vazio, permissão negada, conflito, retorno de pagamento ou impressão incerta.
8. Só usar a expressão **"visualmente homologado"** quando existir evidência capturada, revisão humana e critérios de aceite assinados.

## 7. Veredito

**O código visual recebeu correções globais de consistência, acessibilidade, performance visual e navegação.** A intenção Apple está estabelecida em design tokens e componentes. A execução integral em aparelho e o pixel-level review ainda **não foram comprovados**. Trata-se de uma melhoria objetiva do frontend e de um relatório de auditoria estática, não de certificação visual ou lançamento comercial.
