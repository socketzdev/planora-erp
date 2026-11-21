## Modal Criar empresa: quatro passos, visual neutro e telefone brasileiro (21/11/2026)

O fluxo atual substitui o wizard anterior de cinco etapas: **Produto → Empresa → Plano → Revisão**. A etapa de convite do responsável foi retirada apenas do modal; o provisionamento de workspace continua sem proprietário inicial e a gestão de equipe segue por seus fluxos próprios. O telefone opcional ganhou prefixo visual fixo **+55**, máscara local para DDD e número (10/11 dígitos), aceita colagem com DDI e é enviado ao backend já com prefixo internacional. Não foi adicionada dependência.

Os cards Food e Outros segmentos, progresso, rodapé, seleção do catálogo de planos e revisão usam base branca/cinza-zinco com verde mínimo. As três explicações redundantes da etapa Empresa foram removidas. Mantidos idempotência, validação, mensagens de erro, recuperação de falha, foto externa com fallback e layout mobile. Testes estáticos/E2E atualizados, mas executar `npm test`, `npm run build` e Playwright no checkout antes de homologar.

# Frontend e experiência do Superadmin (estado atual)

**Fonte:** `src/App.tsx`, `src/lib/auth-client.ts`, `src/components/`, `src/index.css`. Esta página é a descrição **como o código está**, não proposta de redesign.

Os contratos e clientes de cada domínio ficam em `src/lib/api/` e são exportados por `src/lib/auth-client.ts`. `src/styles/ios-mobile.css` define a ordem das folhas de estilo mobile.

## Indicadores de Empresas padronizados com Financeiro no PC (21/11/2026)

Na página `/superadmin/companies`, os **quatro cards de indicadores** agora usam a mesma composição visual dos quatro cards de resumo do Financeiro no desktop (`src/components/superadmin/billing-page.tsx`): `rounded-xl`, borda semântica `border-border/80`, fundo branco, `shadow-none`, 16px de padding, rótulo discreto com 11px, número com 24px e ícone verde de 32px à direita. A alteração usa somente variantes **`md:` (>=768px)** sobre os cards existentes. O mobile preserva a apresentação anterior com ícone à esquerda, dimensões e tipografia iPhone.

Sem mudanças em valores/endereços de API, lógica de KPIs, Financeiro, outros componentes, login ou permissões. Regressões estáticas conferem o contrato de classes com o Financeiro e Playwright foi ampliado para 390, 1024 e 1440px; execução real de `npm test`, build, navegador e CircleCI depende de CI externo.

## Modal Criar empresa: seleção limpa e imagem editorial (21/11/2026)

O primeiro passo do wizard de 5 etapas foi simplificado em `src/components/superadmin/create-company-dialog.tsx`. A coluna ilustrativa não utiliza mais a folha de thumbnails de mini-ilustrações: passa a exibir **uma única fotografia externa de restaurante** (Unsplash, licenciada para uso comercial) com `object-cover`, cantos suaves e legenda de provisionamento técnico sobreposta. Sem imagem local adicionada ao repositório; indisponibilidade do CDN gera fallback elegante em gradiente, sem bloquear o cadastro. O banner móvel reaproveita a mesma imagem e fallback.

A escolha principal ficou reduzida a **um único cartão Planora Food selecionado**. Os três produtos planejados (Serviços, Comércio, Imóveis) aparecem somente ao expandir `Outros segmentos`, como informação **não selecionável**, sem botões Prévia nem imagens trocadas dinamicamente. O backend continua criando apenas `platform=food`. Mantidos a validação, as cinco etapas, catálogo de planos real, proteção de idempotência, MFA, convites e UX de erro/progresso.

Testes `tests/company-wizard-layout.test.mjs` e `tests/e2e/company-create-wizard.spec.ts` foram atualizados para a foto única, seção recolhível e fluxo completo. **A execução real de Node/Playwright/CircleCI ainda precisa ser comprovada no HEAD da PR.**

## Empresas: implementação baseada no mockup aprovado (21/11/2026)

A interface `/superadmin/companies` foi **reconstruída em React no repositório**, em vez de gerar outra imagem. A referência visual escolhida apresenta quatro cartões de indicadores reais na parte superior, um diretório de empresas com busca/filtro e ações compactas no desktop, e cartões agrupados no iPhone. Nosso tema permanece branco e verde com vidro discreto, sem alterar a sidebar nem a tabbar compartilhadas.

**Dados e contratos:** os indicadores `Total de empresas`, `Ativas`, `Inativas` e `Estruturas prontas` usam exclusivamente `overview.summary` fornecido pelo `SuperadminDashboard`. O quarto é derivado de `totalCompanies - notConfiguredCompanies` e descreve apenas bootstrap técnico, **não uma operação Food ativa**. Se o overview não está disponível, exibe `—`, nunca um número fictício. Lista de empresas, paginação SQL, filtros debounce, CSV seguro, alteração de status, detalhes e dialogs conservam as funções anteriores.

No iPhone, os cartões usam toque em toda a linha para abrir detalhes, nome/status/telefone real, metadados de cadastro e estrutura, e ações responsivas com tratamento de `readOnly`. No desktop, a tabela continua completa, com ações por ícones rotulados para leitores de tela e tooltip nativa. Nenhum CNPJ, taxa de crescimento, empresa fictícia, cobrança ou gráfico falso foi introduzido.

Teste E2E adicional verifica os KPIs comparando texto com `GET /api/admin/overview` autenticado, com variantes de viewport **320/375/390/430/767/1024/1440px**; testes estáticos confirmam proveniência e preservação de ações. **Execução em navegador e CircleCI continua pendente de comprovação** neste runtime sem checkout.

## Empresas: tabela e cartões responsivos (21/11/2026)

A tela `src/components/superadmin/companies-page.tsx` foi refinada mantendo a arquitetura shadcn/React existente, sem modificar rotas nem operações. O cabeçalho agrupa título, descrição e CTA Criar empresa; o card agora exibe total real de empresas e uma toolbar única com busca, filtro de status, CSV e atualização. A tabela desktop tem divisórias, densidade e hierarquia de ações refinadas, com rolagem local quando a largura for insuficiente. O rodapé de paginação tem uma área própria e rótulo acessível.

No celular, os cartões agrupados de empresas apresentam nome/status/contato, informações de cadastro e ambiente, ações em grade de 2 colunas e **cabeçalho inteiro clicável** para abrir os detalhes, com alvo de toque amplo. Em 320px, as informações secundárias ficam em uma coluna, e a toolbar empilha sem overflow. Nada foi alterado nos clientes HTTP, filtros debounced, permissões, estados de gravação ou backend.

Testes em `tests/ios-mobile-visual.test.mjs` e `tests/e2e/ios-mobile.spec.ts` cobrem seletores, handlers, filtros e responsividade a 320, 390, 767, 1024 e 1440px, além de capturas quando Playwright rodar. **Execução real de build, navegador e CircleCI não confirmada neste ambiente.** A implementação é uma PR em revisão, não uma mudança já homologada na `main`.

## Revisão visual iPhone · PR #157 (apenas mobile)

A experiência do Superadmin até 767px foi harmonizada com padrões de navegação e conteúdo do iPhone: tab bar flutuante com estado ativo no símbolo, navegação secundária “Mais”, páginas em cartões agrupados sobre o canvas cinza-claro, campos de 16px, controles de toque, modais Radix em bottom sheet, notificações em formato inbox, estilos nos convites e no tenant.

Os seletores novos estão em `src/styles/ios-mobile.css`, todos sob `@media (max-width: 767px)` ou subfaixas. O marcador `data-planora-ios-page` foi aplicado aos oito destinos de Superadmin para manter o design organizado por página. Marcações extras em convites e equipe permitem regras mobile sem modificar rotas ou permissões. O desktop >=768px mantém o estilo Efferd branco, com zoom 105% e tabela original.

Os testes em `tests/e2e/ios-mobile.spec.ts`, `tests/e2e/browser-compat.spec.ts` e `tests/ios-mobile-visual.test.mjs` cobrem a estrutura e os efeitos. **Execução de build, WebKit/Safari e CircleCI ainda não confirmada no SHA desta PR.** Ver detalhes em `docs/IOS_MOBILE_VISUAL_2026-11-21.md`.

## Fonte Apple exclusiva da interface mobile

Em telas até **767px**, a tipografia passa a usar o token `--planora-ios-font` em `src/styles/ios-mobile.css`, com `-apple-system` (SF Pro nativa do iPhone) e `system-ui` moderno como fallback em outros sistemas. A regra alcança inclusive Radix Portals, login e rotas diretas de convites. Para `pre/code/.font-mono`, a prioridade é SF Mono (se instalada), com alternativas monoespaçadas. Sem `@font-face`, sem font file distribuído e sem nova dependência.

A alteração ocorre apenas no breakpoint móvel; **PC 768px+ permanece idêntico**. Testes E2E e estáticos verificam o escopo e a consistência, mas aguardam execução na CircleCI no SHA dessa branch.

## Stack e restrições

React 19 + TS + Vite 8, Tailwind 4 + shadcn/ui `radix-nova`/Radix, Lucide icons, Recharts, preset `b2pjIZwOW`. Registro visual Efferd Dashboard 3 adaptado à Planora. Layout claro permanentemente, corpo branco puro, verde como acento, **sem tela em dark mode automático**.

## Ajustes mobile responsivos, sem alterar desktop (PR #157)

Até **767px** o visual Apple-like é mantido em `src/styles/ios-mobile.css`. O `AppHeader` reserva espaço para três ícones com áreas de toque 44x44 px e adapta títulos longos em telas <=400px. O sino de notificações é um `SheetTrigger` portaled, portanto seu Liquid Glass precisa de um seletor explícito `[data-planora-notification-bell]` além de `[data-slot="button"]`.

A grade de KPIs da Visão Geral, Relatórios e Financeiro passa a uma coluna em largura <=359px. Em <=480px, a paginação e o cabeçalho do `TenantWorkspace` permitem distribuição em múltiplas linhas. Textos longos e containers internos possuem largura mínima zero para reduzir overflow, sem ocultar tabelas que precisam de rolagem própria. O nome do usuário não fica exposto ao lado do avatar entre 640 e 767px.

Testes de `tests/e2e/ios-mobile.spec.ts` verificam a largura da página e do container de conteúdo nas sete rotas do Superadmin em 320, 375, 390, 430 e 767px, assim como sino, cabeçalho e botões do tenant. **Criados, mas não executados neste ambiente**. Cores, densidade, sidebar e zoom desktop (>=768px) permanecem os mesmos.

## Navegação e rotas

| URL | Tela | Exige |
|---|---|---|
| `/` | bootstrap da sessão, login ou visão protegida conforme usuário | sessão opcional |
| `/superadmin` | Visão geral | `role=superadmin` |
| `/superadmin/companies` | Diretório de empresas | `role=superadmin` |
| `/superadmin/security` | Segurança/MFA | `role=superadmin` na UI atual; MFA API aceita usuário autenticado |
| `/superadmin/integrations` | WhatsApp por link e exportação manual de empresas CSV | `role=superadmin` |

A navegação não usa React Router: `src/components/superadmin/dashboard.tsx` mantém `activeSection` via `window.location.pathname`, `history.pushState` e `popstate`. Deep links precisam do fallback SPA (`try_files {path} /index.html` no Caddy). Atualizações completas durante navegação **não** são o comportamento desejado; depurar rotas e efeitos se surgir reload automático.

`src/App.tsx` consulta `authClient.current()` antes de renderizar. Mostra erro de API com retry, login para visitante, tela de acesso limitado para `role=user`, e dashboard para Superadmin; usuários comuns veem `TenantWorkspace` com empresas autorizadas, equipe e estado técnico do workspace. Mensagens de 401/403 são tratadas no cliente para encerrar a visualização.

## Árvore visual simplificada

~~~text
<App>
 ├─ Verificando sessão / Erro de API / LoginForm / Usuário comum
 └─ SuperadminDashboard
      ├─ DashboardShell (AppShell + AppSidebar + AppHeader)
      ├─ Overview (lazy)
      │    ├─ Saudação e ações
      │    ├─ DashboardStats
      │    ├─ ConversationVolumeChart
      │    ├─ ChannelBreakdownChart
      │    ├─ CsatResponsesChart
      │    ├─ FirstReplyTimeChart
      │    ├─ RecentConversations (na prática empresas recentes)
      │    └─ SupportActivity (na prática auditoria admin)
      ├─ CompaniesPage
      ├─ IntegrationsPage (lazy)
      ├─ SecurityPage (lazy)
      └─ CreateCompanyDialog (compartilhado)
~~~

Os nomes `ConversationVolume`, `CsatResponses` e `RecentConversations` vieram da referência visual. **Não há conversas, CSAT ou tickets de suporte no domínio de dados do produto.**

## Visão geral

- Saudação varia com hora em `America/Sao_Paulo`. Nome exibido é derivado da parte do e-mail antes do `@`. Não existe cadastro de `display_name` no DB atual.
- Header com gradiente **suave dentro de card** (verde-claro→branco), botões Ver empresas/Criar empresa.
- KPIs reais: total, ativos administrativamente, inativos e novos no mês; tooltip/nota evidencia número não configurado para operação.
- Gráficos: 12 meses de crescimento acumulado, situação dos cadastros, novos por mês e 7 semanas; todos alimentados por `overview` do banco e sem dados monetários inventados.
- Cinco empresas recentes; busca ali filtra **apenas as recentes**, não o catálogo completo. Pesquisa geral está em CompaniesPage.
- Até oito eventos de alteração administrativa aparecem em Atividade. Estado vazio mostra ilustrações e textos, não gráfico fake.

## Diretório de empresas

- `CompaniesPage` chama `adminClient.listCompanies` com `search/status/page/limit` (padrão 20).
- Buscar nome, filtrar status, paginar, ativar ou desativar o **cadastro administrativo**, com confirmação e feedback.
- Exibe estado de configuração separado (`Não configurado`/pronto). Não alterar status operacional para "pronto" sem endpoint real.
- Ação **Estrutura** abre `CompanyIsolationDialog` com Radix/shadcn. Busca dados reais de configurações/vínculos e integra `TeamManagement`: membros, cargos, convites e revogações. Mostra loading/erro/empty com fundo branco e acentos verdes, **sem** prometer workspace Food. Respeita layout branco com verde como acento.
- Possui ação WhatsApp para telefones com DDD/internacional completo e download CSV dos cadastros filtrados. São ferramentas locais, sem autenticação externa; consulte [INTEGRATIONS.md](INTEGRATIONS.md).
- Modal de cadastro aceita nome e telefone opcional, gera UUID com `crypto.randomUUID()` e mantém a mesma chave de idempotência após falha de rede; fecha e reinicializa após sucesso/cancelamento.
- A criação persiste `company_settings` mas **NÃO** cria ambiente Food nem mesas. A equipe é atribuída depois, via convites explícitos aceitos pelo destinatário; não há conta de funcionário implícita.

## Segurança da conta

- `SecurityPage` lê `/api/auth/mfa/status`.
- Opcionalmente solicita senha para iniciar, desenha QR local a partir de URL `otpauth`, confirma TOTP e mostra códigos de recuperação que não devem ser logados/armazenados.
- Permite rotacionar códigos, desativar MFA e alterar senha (ações exigem senha e segundo fator quando ativo).
- A biblioteca QR foi incluída localmente sob MIT; não usar serviço externo de QR para segredos TOTP.
- A segurança da conta é reutilizada por Superadmin e funcionários via `SecurityPage`, com autenticação/MFA por sessão. `TenantWorkspace` é a área de contas `user`, com seleção de empresa e gestão de equipe owner/manager. `AcceptInvite` aceita convite em `/#invite=TOKEN`. Todas as telas usam shadcn e branco/verde (veja [TEAM.md](TEAM.md)).

## Sidebar, responsividade e busca

- shadcn `SidebarProvider`/`Sidebar` com colapso para ícones, `Sheet` móvel, tooltips e submenus.
- `src/components/app-shared.tsx` contém itens reais: Visão geral, Empresas, Segurança e Integrações. Financeiro, Relatórios, Configurações e Ajuda ficam desativados.
- Botão Criar empresa abre modal, não muda de plataforma. `Ctrl/⌘+K` abre **busca no menu**, não busca global em todos os dados; não intercepta quando entrada/diálogo estão ativos.
- Card ilustrado `/illustrations/sidebar-highlight.webp` no rodapé com X; preferência persiste em `localStorage` usando chave prefixada por `user.id`. Esse storage contém **apenas preferência não sensível**, nunca sessão/segredo.

## Design e tokens

- `src/index.css` tem um único `:root`, `--background: oklch(1 0 0)`, `--card: oklch(1 0 0)`, `--sidebar` levemente acinzentada e `--chart-*` em verdes.
- Componentes shadcn em `src/components/ui/*`, aliases de `components.json`.
- Fundo de página **branco**; não substituir por verde chapado. Usar gradações discretas só em cards ou feedback, evitar brilho excessivo, sombras grandes e microtipografia ilegível.
- Usar ícones Lucide, bordas discretas, estados de loading/empty/error, foco visível e labels acessíveis.
- Uma decisão histórica solicitou conteúdo um pouco maior (~105%) sem crescer sidebar; verificar visualmente em 390/768/1440 px, não aplicar `zoom` global que prejudique responsividade.
- Font stack é system UI (prioriza fonte nativa), não há arquivo de fonte comercial distribuído.

## Como evoluir sem bagunçar a UI

1. Rever `DESIGN_SYSTEM_SUPERADMIN.md` e referência Efferd antes de escrever componentes.
2. Usar componentes de `src/components/ui` sempre que existirem.
3. Modelar estados: vazio, vários registros, erro de rede, loading, permissão revogada, mobile e teclado.
4. Contratos novos exigem atualização simultânea de `src/lib/auth-client.ts`, backend, tests e `docs/API.md`.
5. Não inserir produtos/áreas ainda não funcionais como links ativos; podem ficar desabilitados com "Em breve".
6. Testar `npm run build`, `npm run test:e2e` e revisão visual real. Teste de strings em fonte não prova UX.

## Experiência de provisionamento v6

- Criar empresa prepara a estrutura isolada e vazia automaticamente, sem etapas artificiais no modal.
- Empresas → Estrutura consulta `isolation.workspace` real. Se o cadastro legado não tiver workspace, mostra **Preparar ambiente** e retry; se pronto, informa versão e contagens reais, sem habilitar ações de Food.
- Área **Minha empresa** usa `GET /api/tenants/:id/workspace` para confirmar no servidor o estado do ambiente selecionado. Alternar empresa descarta o estado anterior; acesso inválido não retorna dados de outro tenant.
- O visual permanece fundo branco puro, bordas sutis, acentos verdes e shadcn. Veja [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).


## Detalhes e painel de cada empresa (20/11/2026)

No diretório `/superadmin/companies`, o nome de cada empresa é um botão acessível que abre `/superadmin/companies/:id`. A página mostra dados do cadastro, criador, fuso/idioma/moeda, status, vínculos, workspace preparado, plano/licença e auditoria. O botão **Abrir painel** leva a `/superadmin/companies/:id/painel`, que concentra equipe e permissões existentes, edição administrativa de fuso, estado do workspace e histórico. Os botões anteriores do diretório, incluindo **Estrutura**, permanecem.

As URLs suportam acesso direto, botão voltar/avançar e atualização de página. A navegação é mantida em `src/components/superadmin/dashboard.tsx` sem introduzir React Router. A API `GET /api/admin/companies/:id/details` é exclusiva do Superadmin e não autentica o administrador como proprietário nem desbloqueia `/api/tenants/*`. `PATCH /api/admin/companies/:id/settings` altera somente um fuso IANA válido, exige papel de escrita, sessão e MFA quando obrigatório, com auditoria por empresa.

**Limite de escopo:** o painel da empresa é administrativo e usa recursos implementados. Não representa o PDV ou a operação Food, que seguem indisponíveis. A liberação precisa de gates E2E, CircleCI e homologação operacional; consulte `docs/COMPANY_DETAILS_PANEL_2026-11-20.md`.

## Consistência visual das páginas secundárias (20/11/2026)

Integrações, Segurança, Equipe administrativa e Financeiro compartilham a mesma direção de Visão geral, Relatórios e Empresas: `text-[22px]` nos títulos, explicações curtas, `Card` shadcn com `rounded-xl` e divisórias finas, branco puro e o verde da marca somente em detalhes ou ação principal. Os indicadores da Equipe e da Segurança são resumos horizontais compactos, não grades de cards enormes; Integrações separa ações reais de itens planejados; Financeiro segue a densidade dos KPIs e das listas de Relatórios.

Só a apresentação foi alterada. Manter rótulos/nomes acessíveis dos controles e semântica dos recursos existentes. Referência, skills e QA pendente: `docs/SUPERADMIN_UI_POLISH_2026-11-20.md`.

## Equipe administrativa e modais shadcn (20/11/2026)

Na tela `Equipe administrativa`, a hierarquia principal é cabeçalho com ações, indicadores reais, tabela de pessoas/cargos e painel de convites para proprietário. Os cards acessórios **Permissões da plataforma** e **Últimas alterações** não aparecem mais; a auditoria no servidor continua existindo e não foi apagada.

O modal de adicionar conta existente / alterar cargo / revogar acesso utiliza as primitives existentes `Dialog`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `Select`, `Avatar`, `Separator` e `Button` do shadcn. Controles mantêm labels e IDs E2E, senha + MFA conforme conta, aviso de ações sensíveis, erro no modal, fechamento impedido durante mutação e área rolável no celular. Os diálogos de convites também seguem o padrão e preservam os controles de emissão, cópia de token em fragmento, cancelamento e revogação. Nenhum endpoint, permissão ou regra de negócio alterado.

## Layout mobile-first da Equipe (20/11/2026)

A tela de equipe mantém apenas a hierarquia de indicadores, membros/cargos e convites. No mobile, as ações do cabeçalho ocupam duas linhas com convite destacado; os 3 KPIs se dispõem em 1+2 células. Até `xl`, membros e convites são cartões de informação com controles de cargo/revogação visíveis e sem tabela horizontal; a tabela shadcn é usada em telas grandes. O painel de convites não repete a ação de criação nem os filtros quando vazio; o ícone de atualização preserva um nome acessível. Operações, permissões e proteção por senha/MFA não mudaram. Ver `tests/e2e/platform-team.spec.ts`. QA visual/CI precisam de execução antes de produção.

## Ajuste de composição da Equipe administrativa (20/11/2026)

A tela usa um cabeçalho simples, seguido por faixa horizontal desktop com três indicadores administrativos agrupados à esquerda e botões de vínculo, atualização e convite à direita. Logo abaixo, `Pessoas e cargos` e `Convites administrativos` dividem a largura em duas colunas (layout `lg`), sem rolagem lateral. Para caber, ambos apresentam linhas/cartões compactos de usuários/convites, não uma tabela de cinco colunas. Em celular, faixas e painéis se reorganizam verticalmente. As ações e os diálogos shadcn funcionam com os mesmos handlers e verificações de autorização no servidor. A validação visual e automatizada precisa ser concluída separadamente.

## Correção mobile sem alterar desktop (20/11/2026)

Após feedback explícito, a mudança de composição horizontal desktop da PR #143 foi revertida na Equipe administrativa: o PC mantém o cabeçalho com ações à direita, faixa de KPIs e os painéis de pessoas e convites em largura total, com tabelas shadcn a partir de `xl`. O celular recebe tratamentos exclusivos (até `sm`): botões Convidar e Vincular com largura total, Atualizar em ícone à direita, KPIs e cartões compactos, estado vazio de convites menor e diálogos adequados ao viewport. Preservadas APIs, autenticação e MFA. Testes E2E incluem dimensões 320/375/390px e regressão desktop.

## Central de notificações administrativa (20/11/2026, branch de revisão)

O sino do `AppHeader` agora chama `src/components/notification-center.tsx`: `Sheet` shadcn à direita, largura adaptável no celular, contador de não lidas, `Tabs` Todas/Não lidas/Arquivadas/Ajustes, `Select` de categoria, ações individuais/em lote e `Switch` para preferências (segurança obrigatória). Lista paginada, estados de skeleton/vazio/erro e links seguros para áreas internas. `notificationClient` tipado comunica com backend em `/api/admin/notifications`; sincronização por polling a cada 30s e quando o navegador retoma foco. Não há push nem entrega externa. API e modelo de eventos detalhados em [NOTIFICATIONS.md](NOTIFICATIONS.md).

## Novo modal Criar empresa (20/11/2026, branch de revisão)

`create-company-dialog.tsx` agora usa Dialog amplo (até 1120px x 840px/94dvh), cabeçalho e rodapé estáveis, área principal rolável e grid de formulário + resumo lateral no desktop. Seletor de tipo via RadioGroup Radix (Food ativo; outros produtos Em breve), Field/Input para dados, Select de planos reais de `billingClient.listPlans()`, acesso inicial opcional e resumo. Ao enviar: **fecha o modal amplo**, abre um segundo Dialog "Criando sua empresa" com spinner enquanto a API trabalha, seguido de "Concluído!" com check animado após resposta verdadeira; em falha, permite retry idempotente ou voltar. O convite seguro do proprietário é exibido uma única vez. Veja [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).

## Wizard ilustrado de criação de empresa (20/11/2026, branch de revisão)

No desktop, `CreateCompanyDialog` combina **painel de ilustração à esquerda (46%)** e **assistente de 5 etapas à direita**: Produto → Empresa → Responsável → Plano → Revisão. Dialog tem largura máxima 1180px e altura até 840px/94dvh, com header/rodapé fixos, `Progress` e área de campos rolável. As 4 imagens externas ilustrativas são carregadas do CDN oficial de DrawKit, sem cópias locais do wizard; futuros produtos são somente pré-visualizáveis, continuam desabilitados na escolha, e não provisionam dados. Campos preservam o estado ao ir/voltar; validação é aplicada por etapa. Em mobile, a coluna ilustrativa é ocultada e há miniatura apenas no passo 1, sem scroll horizontal. Mantidos os modais reais de processamento, sucesso animado e erro/retry idempotente da PR #146. Veja [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).

## Correções adicionais do wizard (20/11/2026)

O componente `ProductArtwork` mantém URLs externas de DrawKit e exibe aviso acessível se a imagem falhar, inclusive no celular. Validação de nome e telefone coincide com o servidor (8–15 dígitos reais); foco move-se ao campo inválido. A criação trata plano alterado, convite inválido e outros erros retornando ao passo correspondente. Em conflitos idempotentes não há novo envio automático. O modal `Criando sua empresa` oculta o botão X via `DialogContent.showCloseButton=false` e não fecha por Escape ou clique externo durante a operação. Após sucesso, plano e campos são limpos. 
O cliente `adminClient.createCompany` usa timeout de 45 segundos; resposta ausente não é interpretada como falha definitiva, e a repetição mantém a chave de idempotência. Testes regressivos no guia [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).


## iPhone visual somente no mobile (21/11/2026)

A auditoria atual usa a documentação oficial do iOS 27 e confirma que menus, selects e diálogos Radix são renderizados em portais. Estilos mobile agora os alcançam via marcadores e seletores globais limitados por media query. Segurança possui lista de ajustes apenas no mobile; menu Mais é agrupado, sem banner desktop; switches e segmentos foram refinados. Continua sendo UI web inspirada no iOS, não um clone nativo perfeito.

A listagem de empresas passa a usar cartões agrupados com todas as ações preservadas no celular; a tabela desktop mantém o mesmo conteúdo e comportamento. A barra inferior se oculta enquanto campos recebem foco, com controles de 44px e adaptações de acessibilidade.

Abaixo de 768px, `src/styles/ios-mobile.css` e `src/components/mobile-tab-bar.tsx` aproximam a UI web das HIG da Apple: superfícies grouped, tabbar com safe area, tipografia nativa, alvos de toque e cabeçalho responsivo único. Na tabbar, Mais usa a sidebar existente, incluindo Segurança, Equipe e Integrações. Login/tenant/wizard/inbox têm retoques sem alteração de fluxo. O desktop permanece com sidebar Efferd, layout branco e zoom 105%. QA e links em [IOS_MOBILE_VISUAL_2026-11-21.md](IOS_MOBILE_VISUAL_2026-11-21.md). Não declarar build/Playwright/CircleCI aprovados até executar.
