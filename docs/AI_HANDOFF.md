## 23/11/2026 · Auditoria funcional de Mesas / Planora Food (branch fix/food-tables-full-review-20261123)

**Dependência:** esta revisão parte da branch de pizzas da PR #199 (migração SQLite v24), ainda não integrada à main. Manter as melhorias de tamanhos P/M/G/GG/EGG, preços e observações desta PR. Não fazer merge de uma revisão isolada na main antes de integrar sua dependência e validar CI oficial.

Auditoria de ponta a ponta pelo código: cards de mesas (livres/ocupadas), abertura de comanda, editor do dono, editor do garçom com fila offline, pedidos na página Pedidos, observações, transferência, conferência, divisão de conta, Caixa, encerramento e impressão não fiscal. Guias de análise/QA consultados: Product Design (índice/audit/contexto), Vercel (verification, backend, deploy/CI, autenticação e proteção), Data (qualidade e validação), Browser. A validação por inspeção de código não substitui capturas reais de tela ou testes no dispositivo.

**Correções implementadas nesta branch:**
- **Dono, Finalizar pedido:** distingue a ação de Adicionar pedido; ao existir rascunho válido, abre diretamente a revisão contextual e permite confirmar/corrigir. Sem itens, abre o catálogo em vez de submeter pedido vazio. Preserva drafts por checkId e idempotência de POST.
- **Dono, Fechar Mesa:** GET autenticado `/checks/:id/close-preview` traz dados reais por empresa/mesa: total não cancelado, recebido manualmente, saldo, pedidos ainda não prontos e `canClose`. Sheet shadcn mostra esses dados, orienta ir a Pedidos/Caixa e mantém o botão de fechamento bloqueado até o backend liberar; POST/PATCH de fechamento continua a revalidar tudo. GET não cria pagamentos nem modifica mesa. Chave idempotente estável em repetição incerta de encerramento.
- **Atualização do painel do dono:** falhas transitórias de rede preservam a última visão consultada para evitar branco repentino; erros de acesso/licença não preservam dados sem autorização. Estado da conferência é limpo quando seleciona outra mesa.
- **Garçom:** um POST confirmado não pode ser reclassificado como rascunho offline apenas porque GET snapshot falhou depois; abertura confirmada mantém checkId e sheet visíveis. Adicionar pedido agora altera a identificação da interface, em vez de somente focar a busca. Limite de 30 produtos distintos, alerta e remoção controlada de produtos fora do catálogo, mantidas filas offline e reenvio idempotente.
- **Pedidos secundários na aba Pedidos:** exigir escolha explícita da mesa/comanda (antes selecionava automaticamente a primeira), aceitar observação individual, suportar pizzas e preços por tamanho via seus IDs próprios, e limitar a 30 itens diferentes antes do envio.
- **Transferências e divisão:** impedir transferir um pedido individual para outra comanda quando seu ticket já pode ter sido impresso; transferência da comanda inteira permanece, com autenticação e controles existentes. Divisão por itens limita distribuição por pessoa ao restante real daquela linha, evitando formulário que cria alocações impossíveis.
- **Testes:** ampliar contratos Node de HTTP, prontidão de fechamento, pagamento em centavos, isolamento, replay, proteção de impressão, revisão de rascunhos e botão; adicionar cenários mobile Playwright de close-preview e Finalizar pedido.

**Limitações reais:** fechamento não emite NFC-e nem confirma recebimento bancário, a fila não garante impressão física, garçom offline depende de sync manual, pedidos com ACK incerto devem manter chave idempotente, e só papel owner/manager fecha mesa. Captura visual em iPhone, navegador Playwright e CircleCI oficial não declarados aprovados até execução confirmada.

## 22/11/2026 · Planora Food: pizzas com tamanhos P, M, G, GG e EGG

- Cadastro **opcional** de produto por tamanho no modal shadcn `Novo produto`: o proprietário seleciona quais tamanhos vende e informa um preço em reais para cada tamanho (P, M, G, GG, EGG). Produtos normais continuam com preço único e sem escolha de tamanho.
- A API aceita `POST /api/tenants/:companyId/food/products` com `{name,categoryId,sizes:[{size,priceCents}],idempotencyKey}` ou o payload legado `{name,categoryId,priceCents,idempotencyKey}`. Tamanhos são uma lista fechada, preços inteiros em centavos, no máximo cinco variantes distintas por comando. Operação auditada, autorizada pelo papel Food, transacional, idempotente e isolada por empresa.
- Migração SQLite **v24** adiciona `food_products.size` nullable com `CHECK` de tamanhos permitidos e índice único por empresa/categoria/nome/tamanho. Nenhuma linha, ID, receita de ingrediente ou pedido antigo é alterado. Cada tamanho é um produto com seu próprio ID, preço e eventual ficha técnica de estoque; configurar receita individual quando necessário.
- O endpoint de cardápio devolve nome completo (`Pizza Calabresa · G`), `baseName` e `size`; proprietário/garçom/entregador enxergam os preços e rótulos corretos sem operar uma segunda tabela de comandas.
- No editor de mesa do proprietário, variantes do mesmo sabor aparecem **em uma única ficha** com botões de tamanhos na ordem P, M, G, GG e EGG, exibindo cada preço; cada seleção tem sua quantidade e observação independentes (até 160 caracteres). O carrinho, a conferência e a impressão preservam tamanho, preço e observação no snapshot imutável do pedido.
- Validação de catálogo, preços, duplicatas, limites, permissão, isolamento, idempotência, não-criação parcial em conflito, histórico e impressão coberta por teste de serviço e roteiro Playwright de 390px. **Não declarar execução E2E, CircleCI, impressão física ou liberação comercial sem verificar.**
- Limitação deliberada: tamanho **não** significa suporte a sabores fracionados, bordas com acréscimo automático, opcionais com preço ou fichas técnicas escaladas automaticamente. Observações são texto livre, e cada variante pode ter receita de estoque própria.

## 22/11/2026 · Food: clique em Adicionar pedido com navegação visível

- **Correção da experiência:** na comanda ocupada, o botão `Adicionar pedido` agora abre uma **tela distinta dentro do bottom sheet**, identificada pelo título `Adicionar pedido`, campo de busca e produtos; o rodapé muda para `Revisar pedido`. Não apenas alterna/coloca foco em conteúdo que já estava presente.
- O editor tem botão `Voltar à comanda` para regressar sem perder o rascunho. A rolagem é reiniciada ao abrir o editor, garantindo visualização desde o topo no iPhone.
- A abertura de uma mesa nova continua levando diretamente ao editor, com identificação da mesa/cliente. `Adicionar pedido` não permanece na tela de edição como um botão que aparenta não fazer nada.
- Se a conta não tiver permissão de escrita no Food ou a licença estiver inativa, o botão exibe uma explicação no painel em vez de simplesmente ficar desabilitado e parecer quebrado. A API mantém suas restrições de acesso.
- Playwright atualizado para exigir mudança visível de título, campo de busca, retorno à comanda, reabertura do editor, e para preservar envio real e reenvio idempotente.
- **Validação:** não declarar testes, CircleCI ou UI em dispositivo real aprovados sem consultar as execuções.

## 22/11/2026 · Food: Adicionar pedido completo nas Mesas (PR #197)

- Compositor compartilhado de pedidos de mesa para proprietário/gerente: busca no cardápio, categorias horizontais quando existirem múltiplas, itens ativos com disponibilidade, controles +/- com 44px, observações individuais de até 160 caracteres, limite de 30 produtos distintos e 99 unidades por produto.
- Carrinho compacto exibido somente depois de selecionar produtos, com quantidades, total calculado em centavos, limpeza do rascunho e revisão contextual da mesa/cliente antes do envio.
- Pedido criado pelo endpoint autenticado `POST /api/tenants/:id/food/orders` (canal table): o servidor confirma estoque, autorização, preços e imprime por fila auditada. Não há geração de nota fiscal nem garantia de impressão física.
- Rascunhos ficam **em memória, por comanda e empresa**, sobrevivendo ao fechamento/reabertura do sheet durante a sessão. Não persistem após recarregar o navegador ou encerrar a sessão. Envio com ACK incerto conserva chave UUID e payload exato para reenvio idempotente; a comanda não pode ser fechada enquanto a solicitação está em andamento.
- Em revisão, os botões comuns do rodapé cedem lugar à ação clara de confirmar ou corrigir o pedido; sem duplicar ações nem poluir estado vazio.
- Playwright ampliado para 390px: categorias, observações, preservação do carrinho, confirmação real e simulação de falha de rede depois da gravação, com reenvio da mesma chave e apenas um pedido no servidor. Contratos Node adaptados.
- **Validação:** testes remotos e build do HEAD ainda precisam terminar; não alegar E2E mobile ou CircleCI verde até conferir os resultados.

## 22/11/2026 · Mesas Food: Fechar Mesa e Adicionar pedido (branch de revisão)

- A ação antes chamada **Encerrar atendimento** passa a se chamar **Fechar Mesa**, tanto no menu do cartão quanto nas ações da comanda.
- A confirmação de fechamento do proprietário/gerente foi movida para um **Sheet shadcn de baixo**, com nome e número da mesa, retorno explícito, botões de 48 px, rolagem e margem inferior da área segura. O servidor continua impedindo fechar comandas com saldo pendente; não há emissão fiscal.
- O compositor real de pedidos por mesa mantém pesquisa, quantidade, observações, revisão e envio à API autenticada. Melhorias: estados de carregamento/erro, visual neutro, alvos de toque e reutilização da **mesma chave idempotente** ao repetir o mesmo pedido após falha incerta de conexão. Enquanto o ACK estiver incerto, não permite alterar o rascunho, evitando que uma nova chave gere uma segunda solicitação.
- Testes de contrato e Playwright foram ajustados para o nome e o fechamento móvel a partir dos dois menus. **Ainda requer execução em CI/ambiente com checkout**, incluindo E2E mobile, lint e build; não há homologação em iPhone físico.
- Escopo: `src/components/food/owner-panel.tsx`, `table-order-composer.tsx` e testes relacionados; sem alterações nas rotas de API, permissões, banco, mesa em si ou Superadmin.

## 22/11/2026 · Planora Food: refatoração estrutural do frontend shadcn

Após feedback de que a PR #181 continuou visualmente ruim, a branch `redesign/food-ux-shadcn-shell-20261122` substitui o menu fake baseado em `Card` pelo `SidebarProvider/Sidebar/SidebarMenuButton/SidebarInset` oficial, com `Sheet` no mobile. A visão geral passou a mostrar KPIs, pedidos e mesas reais; as seções de Cardápio, Pedidos/Delivery, Bairros, Mesas e Estoque usam tabelas e formulários sob demanda em Sheets, tirando campos permanentes da página. Topbar sem badge redundante e cores/tokens neutros unificados apenas sob `[data-planora-food]`. Todos os handlers operacionais e rotas continuam os mesmos; backend intocado. Documentação: `docs/FOOD_FRONTEND_REDESIGN_2026-11-22.md`.

**Ainda não homologado:** sem build, TypeScript, navegador ou Playwright executados neste ambiente. Executar `npm run test && npm run typecheck && npm run lint && npm run build && npm run test:e2e` antes do merge; verificar 320px, sheets, caixa, print e offline.

## 22/11/2026 · Redesign shadcn/ui de TODO o Planora Food

Implementação em `design/food-shadcn-modern-ui-20261122` para todos os papéis Food (proprietário, gerente, garçom, entregador, caixa) e subfluxos: Cardápio, Mesas, Pedidos, Estoque, Relatórios, Impressão, Caixa, Divisão, Histórico, Bairros e Offline. **Não modifica backend nem Superadmin.** Usa componentes shadcn/Radix existentes e um único sistema visual branco/neutro com verde suave. `FoodWorkspace` unifica topbar e `FoodOwnerNavigation` unifica desktop/mobile. KPI Card, Skeleton, Button, Badge, Dialog, Select e Separator com design sem CSS de hacks excessivos. `food-mobile.css` reduziu de ~595 a ~195 linhas, preservando regras críticas de impressão, safe area e bottom sheets. Ler `docs/FOOD_SHADCN_UI_2026-11-22.md`.

Validação: 12 verificações estáticas positivas, tags JSX balanceadas, porém **sem npm build, typecheck, lint nem testes E2E executados** neste ambiente: o shell não consegue clonar o repo por DNS. **Não mesclar/propor homologação em produção antes de testes.**

## Correção: botão Abrir painel no Superadmin (22/11/2026)

O botão "Abrir painel" em detalhes da empresa antes levava somente à subpágina de configurações administrativas, sem consultar a operação Food. A nova branch `fix/real-company-food-panel-20261122` adiciona o componente `src/components/superadmin/admin-food-panel.tsx`, o endpoint `GET /api/admin/companies/:companyId/food-panel`, o serviço `server/admin-food-panel.mjs` e o tipo cliente em `src/lib/api/companies.ts`. O painel agora exibe dados reais de mesas, pedidos, cardápio, estoque, caixa e impressão, com paginação limitada e contadores completos. O Superadmin tem acesso somente de leitura: não ganha sessão tenant, não assume conta do proprietário, não executa mutações operacionais. O GET exige `requireSuperadmin`, isola as consultas pelo `company_id` e audita `company.food_panel_viewed`. Endereços de entrega e referências financeiras não são expostos. Recursos administrativos existentes (equipe e fuso horário) permanecem abaixo. Tests `tests/admin-food-panel.test.mjs` e `tests/e2e/company-details-mobile.spec.ts` exigem execução; não alegar homologação. Manter na PR, sem merge.

## Visual mobile do Planora Food no PR #176

As telas de gerência, caixa, garçom e entregador usam o tema Food de `src/styles/food-mobile.css` até 767 px. O shell online e a retomada offline do garçom usam o mesmo escopo. A navegação principal da gerência fica embaixo, com as outras seis seções no painel Mais. O diálogo usa Radix e respeita foco, áreas seguras e rolagem. O breakpoint desktop mantém a navegação lateral. Veja [IOS_MOBILE_VISUAL_2026-11-21.md](IOS_MOBILE_VISUAL_2026-11-21.md).

## Melhorias operacionais do Planora Food no PR #176

A migração v22 preserva as filas antigas na via Geral, com os mesmos estados, reservas e tentativas. Pedidos novos capturam observações e setores. O servidor separa os fluxos de comandas, estoque e delivery em `server/food-check-service.mjs`, `server/food-stock-service.mjs` e `server/food-delivery-service.mjs`. As rotas estão descritas em [API.md](API.md).

A edição offline cria uma nova chave idempotente dentro da transação IndexedDB e preserva a posição na fila. Uma resposta de rede ambígua mantém o comando original para reenvio seguro. Transferências, pagamentos divididos, produção e contagem física conservam as transações do SQLite. Uma entrega devolvida mantém os recebimentos anteriores e exige conferência para eventual correção no caixa ou no estoque.

Impressão usa a via por setor e a seleção de impressora do sistema. Equipamento físico e Safari em iPhone ainda exigem homologação. O PR segue em rascunho.

## Revisão do PR #176 (22/11/2026)

O PR segue em rascunho. A migração v21 adiciona `food_print_jobs.started_at` e marca reservas anteriores como incertas. O backend permite um único início autorizado por tentativa de impressão. A empresa com turno de Food recebe `COMPANY_HAS_FOOD_CASH_RECORDS` ao tentar excluir seu cadastro.

A fila IndexedDB mantém as chaves originais, envia a abertura antes dos pedidos da mesma comanda e pausa só os dependentes quando o servidor confirma um conflito. O operador pode revisar, tentar novamente ou descartar a abertura com os pedidos dependentes. Falhas de conexão e respostas não confirmadas preservam os rascunhos para nova tentativa. A cópia local exclui os nomes dos clientes já registrados no servidor. Pedidos e entregas têm paginação. A gerência pode substituir um entregador que perdeu acesso em uma entrega despachada.

## Planora Food, fase 3 na mesma PR #176 (21/11/2026)

O proprietário autorizou a terceira implementação e mantivemos a PR draft, sem merge. Schema v20 em server/food-inventory-schema.mjs, ativado em server/db-schema.mjs. Serviço server/food-inventory.mjs implementa produto × ingrediente, saldo inteiro, entradas/perdas com motivo, movimentações e snapshot de consumo, com controle transacional de baixa/restauração; server/food-reports.mjs oferece relatórios de 7/30 dias com pedidos e pagamentos manuais em conceitos distintos. server/food-operations.mjs valida e consome ingredientes na aceitação, devolvendo quantidade original somente se ainda Confirmado; em Preparando mantém baixa e gera evento de conferência física. server/food-read.mjs envia dicas stockTracked/stockAvailable; o offline volta a validar no servidor. Novas telas lazily loaded: src/components/food/owner-inventory.tsx e owner-reports.tsx; novas rotas em server/routes/food.mjs e cliente src/lib/api/food.ts. Testes tests/food-inventory.test.mjs e tests/food-inventory-http.test.mjs foram escritos, sem execução. Leia FOOD_PHASE3_2026-11-21.md. Não declarar CI verde ou comercialmente homologado. Não implementar KDS.

## Continuação Planora Food, etapa 2 no mesmo PR #176

A implementação 2 acrescentou schema v19 (server/food-cashier-schema.mjs), serviço server/food-cashier.mjs, rotas /register e /fiscal/status em server/routes/food.mjs, UI src/components/food/cashier-panel.tsx e cashier-panels.tsx, client src/lib/api/food.ts. Cargo cashier passa a entrar no Food; proprietário/gerente tem tab Caixa. A comanda requer pagamento manual exato antes de ser encerrada; pagamento bloqueia cancelamento ou novos pedidos na conta. Logs e chave idempotente evitam duplicar cobranças por tentativas repetidas. Impressão incerta agora admite review e acknowledge físico sem reimprimir; retry continua sob gerência. Tests/food-cashier.test.mjs e tests/food-cashier-http.test.mjs aguardam execução, bem como todo o build. Não há integração bancária, PIX real, gateway nem NFC-e. Leia FOOD_PHASE2_2026-11-21.md. NÃO mesclar PR automaticamente.

## Fundação operacional Planora Food (PR 21/11/2026)

O pedido explícito do proprietário autoriza iniciar mesas, comandas, cardápio, entregas e impressão sem KDS. Branch `feat/food-operations-foundation-20261121`, baseada na `main` `ecff42c34793`. Schema v18 aditivo em `server/food-schema.mjs` (papel courier e domínio Food), rotas em `server/routes/food.mjs`, serviços em `server/food-operations.mjs`, `server/food-read.mjs`, `server/food-print.mjs` e autorização `server/food-core.mjs`. Frontend isolado em `src/components/food/`, API tipada `src/lib/api/food.ts`, fila offline em `src/lib/food/offline.ts` e shell sem API em `public/food-sw.js`. Nenhum KDS foi criado. O modelo de impressora não foi informado; a fila usa diálogo de impressão do SO, 58/80 mm e confirmação humana, não certeza do hardware. NFC-e e pagamentos reais não são emitidos. Testes novos em `tests/food-operations.test.mjs` e `tests/food-http.test.mjs` precisam de execução. Leia `docs/FOOD_ARCHITECTURE_2026-11-21.md`. **Não declarar CI verde**: créditos CircleCI insuficientes.

## Remediações da auditoria da main (21/11/2026)

Branch: `fix/audit-remediations-20261121` (base `a2a06da20f22`). Foram reparados: histórico de eventos após exclusão de empresa no dashboard, CSP para a imagem externa Unsplash do wizard, quotas de usuários por contrato na criação e aceite de convites, fila de recuperação filtrada por vencimento próximo e erro de timeout com texto genérico. Os testes adicionais estão em `tests/company-management.test.mjs`, `tests/team.test.mjs`, `tests/billing-recovery.test.mjs` e `tests/production/deployment-files.test.mjs`. Sem checkout/Node CI neste ambiente e sem permissão para ler status do CircleCI via GitHub: **não declarar regressões verdes ou merge em main até validação remota do SHA**. A arquitetura de Food operacional, gateway e deploy real não foi construída nesta remediação.

## Menu de ações de empresas (21/11/2026)

As linhas do diretório usam o mesmo grupo de atalhos no desktop e no mobile. `CompanyActionsMenu` e `CompanyActionDialog` também são usados nos detalhes. Ativar e desativar altera o status cadastral. O proprietário da plataforma pode solicitar `suspend` em `POST /api/admin/billing/subscriptions` para uma licença vigente e não gerenciada pelo gateway. A ação impede operações sujeitas à licença, preserva os prazos e registra `subscription.suspended_manually`. A exclusão usa a rota existente e exige empresa desativada, confirmação exata do nome e ausência de vínculos financeiros protegidos.

## Refinamento visual do Planora mobile (21/11/2026)

A branch `style/iphone-mobile-visual-20261121` parte do PR #172. Os estilos em `src/styles/ios-mobile-*.css` atualizam os títulos, a barra inferior, o menu Mais, o login, os menus portaled e as folhas Radix somente até 767 px. Os atributos adicionados nos componentes servem para aplicar esses estilos. A cobertura Playwright inclui a cápsula ativa, o seletor de login e a geometria da folha Mais. Ver [IOS_MOBILE_VISUAL_2026-11-21.md](IOS_MOBILE_VISUAL_2026-11-21.md).

## Organização do código (21/11/2026)

A branch `refactor/organize-code-20261121` parte do PR #171, que restaura a compilação. O servidor registra os módulos de `server/routes/` em `server/app.mjs`. Os módulos usam as funções compartilhadas de `server/http.mjs` e `server/http-session.mjs`. O acesso SQLite continua em `server/db.mjs`, que inicializa o schema v17 em `server/db-schema.mjs` e exporta a função de transação existente.

No frontend, `src/lib/auth-client.ts` continua sendo o ponto de entrada dos clientes HTTP de `src/lib/api/`. A listagem de empresas separa o diretório responsivo do carregamento, filtros e diálogos. O cadastro separa o diálogo de processamento e resultado do formulário. Os estilos mobile são carregados por `src/styles/ios-mobile.css` na ordem de base, componentes, sobreposições e adaptações.

## Correções após revisão da main 2a62ec5 (21/11/2026)

O build encontrava uma referência à etapa removida de responsável e um import sem uso. O editor de perfil agora usa o nome, telefone e identidade visual carregados no GET de detalhes como referência para enviar somente os campos alterados. Em conflito de idempotência, a ação de conferir empresas abre o diretório atualizado. Os botões de atualizar e de notificações voltam a compartilhar o mesmo formato circular no cabeçalho mobile.

As suítes de migração e restauração passaram a cobrir o schema v17 e a recuperação da identidade visual criptografada. O projeto Chromium do Playwright tem nome explícito. Os testes de navegador cobrem atualização concorrente antes de abrir o editor, navegação em conflito, exclusão com nome exato no mobile e clique pelo fundo sem depender da hierarquia visual do botão. O gate remoto continua sendo o CircleCI no SHA da PR.

## Perfil de empresa com banner/logo (21/11/2026)

Branch: `feat/company-brand-profile-editor-20261121`. O usuário pediu remover texto "Nova organização / Etapa 1 de 4", abrir detalhes pelo fundo inteiro dos itens da lista e transformar Editar cadastro em modal grande, com banner e logo estilo edição de perfil (Discord) e exibir imagens nos detalhes. Implementados componentes `CompanyProfileMedia`, editor com seleção/remoção e prévia, descrição + site, conversor client-side raster/WebP, migração v17 `company_branding`, validação do payload e carregamento apenas em `GET /api/admin/companies/:id/details`. Listagem não serializa imagens. Botões internos de ação mantidos na camada superior de cards e linhas; controle nativo de clique pelo fundo preserva teclado. O novo recurso não altera roles, assinaturas ou o provisionamento. Testes e documentação em `docs/COMPANY_PROFILE_BRANDING.md`. **Build e Playwright ainda não foram executados localmente, checar CI antes de homologar.**

## Modal Criar empresa clean com quatro etapas (21/11/2026)

A implementação atual em `src/components/superadmin/create-company-dialog.tsx` usa **Produto → Empresa → Plano → Revisão**. A etapa Responsável e convite imediato foram removidos do wizard, sem alterar o backend opcional de convites. Entrada de telefone brasileiro com +55 visual e máscara dinâmica, validação de 10/11 dígitos nacionais e envio com +55. Interface shadcn neutra, cards discretos, plano do catálogo real e revisão em linhas simples; sem banners explicativos redundantes. Testes atualizados em `tests/company-wizard-layout.test.mjs`, `tests/e2e/company-create-wizard.spec.ts` e `tests/e2e/superadmin.spec.ts`. Nenhuma nova dependência. Execução real do build/Node/Playwright/CircleCI não foi verificada nesta sessão; não descrever como homologado. Esta entrada prevalece sobre descrições históricas de 5 etapas abaixo.

## Simplificação do modal Criar empresa (21/11/2026)

O usuário mostrou screenshot de `Criar empresa` e pediu corrigir a ilustração feia (thumbnail com mosaico de minidesenhos) e a seleção de segmento poluída por 4 cards e prévias. Na branch `style/simplify-create-company-product-step-20261121`, o componente `src/components/superadmin/create-company-dialog.tsx` foi refinado: fotografia Unsplash externa e em formato cover na coluna esquerda, fallback de gradiente local sem CDN, banner mobile com mesma imagem, apenas Planora Food selecionado, e futuros produtos somente em `<details>` recolhido sem possibilidade de seleção. Removidos `previewProduct` e imagens/previews de nichos futuros, mantendo todas as cinco etapas, criação/convites/MFA/planos/idempotência.

Testes atualizados em `tests/company-wizard-layout.test.mjs` e `tests/e2e/company-create-wizard.spec.ts`; testar no WebKit/Chromium, mobile 320px e validar no CI antes de merge. Nenhuma mudança em servidor/contratos/backend ou dependências. Imagem externa licenciada pelo Unsplash, com tratamento de falha.

---

## Pedido posterior: cards de Empresas iguais aos do Financeiro só no PC (21/11/2026)

O usuário pediu especificamente a apresentação dos **quatro cards KPI** na tela Empresas igual à do Financeiro no desktop, mantendo o design Apple do celular, e autorizou merge imediato na main. Na branch `style/companies-desktop-kpis-match-financeiro-20261121` foram adicionadas exclusivamente classes Tailwind `md:` (>=768px) ao bloco `companyMetrics.map` em `src/components/superadmin/companies-page.tsx`, replicando o Financeiro (`billing-page.tsx`): contorno arredondado 12px, sombra nenhuma, rótulo em 11px, número em 24px, ícone verde 32px à direita. As classes de mobile existentes não foram removidas e os dados reais permanecem intactos. Testes em `tests/ios-mobile-visual.test.mjs` e `tests/e2e/ios-mobile.spec.ts` cobrem comparação de estilo e geometria em 390,1024,1440px.

Não houve mudanças nos outros componentes, rotas, backend ou dependências. Verificar CI no SHA integrado quando disponível, pois execução real de build/Playwright não é acessível no ambiente atual.

---

## Reconstrução real da página Empresas a partir do segundo mockup (21/11/2026)

O usuário rejeitou a aparência da PR #159 e escolheu o **segundo mockup** com quatro indicadores, tabela moderna e versão iPhone. Pediu explicitamente **CÓDIGO, não outra imagem**. Criada branch `style/companies-screenshot-ui-rebuild-20261121` a partir da main após o merge da PR #159. Alteradas `src/components/superadmin/dashboard.tsx` (passagem do `overview.summary` real) e `src/components/superadmin/companies-page.tsx` (KPI + novo diretório com ações desktop e cartões iOS). As estatísticas vêm do overview autenticado, não da lista paginada; estrutura pronta é apenas provisionamento técnico (`total - notConfigured`). Mantidos filtros, CSV, edição, status, readOnly e demais fluxos originais. Atualizados CSS mobile e regressões estáticas/Playwright, incluindo comparação com `/api/admin/overview` em 7 larguras. Sem dados mock ou arquivo de imagem gerado.

**Gate:** inspeções estáticas em andamento; `npm ci`, build, Playwright, WebKit e CircleCI ainda não executados por indisponibilidade de checkout remoto no container (DNS). Não relatar como visualmente homologado sem screenshot de navegador executado. Trabalhar com PR draft e não mergear sem validação.

---

## Revisão da página Empresas (desktop e iPhone) · 21/11/2026

O usuário forneceu screenshot de `/superadmin/companies` e pediu melhorar a apresentação excessivamente espaçada da tabela e a responsividade mobile. Criada branch `style/companies-table-mobile-responsive-polish-20261121` sobre `main`. Modificada a renderização de `src/components/superadmin/companies-page.tsx`: toolbar compartilhada com busca, status, CSV e reload; card/cabeçalho com CTA e contagem real; tabela desktop mais organizada; agrupamento de metadados e ações mobile; cabeçalho inteiro do cartão é botão de detalhes com alvo maior; rodapé de paginação sem conteúdo solto.

Preservados todos os contratos operacionais: `adminClient.listCompanies`, debounce e paginação, `adminClient.setCompanyStatus`, diálogos de edição/isolation, CSV com query/status e permissões `readOnly`. Não modificar server/API, dependências nem visual de outras páginas. Atualizados `tests/ios-mobile-visual.test.mjs` e `tests/e2e/ios-mobile.spec.ts` com novas invariantes, comportamento e cinco breakpoints, além de captura quando executados. **QA runtime, Safari e CircleCI devem ser verificados; não há execução real confirmada nesta sessão.** Não fazer merge automático sem gate válido.

---

## Unificação de fonte em toda a interface mobile (21/11/2026)

Após o merge da PR #157 (squash `f112052deb620637d6caf794a73f8b63c8b4387a`), o usuário solicitou **mudar todas as fontes apenas no mobile**. Foi criada a branch `style/iphone-system-font-mobile-only-20261121` a partir da `main`. A fonte escolhida é a San Francisco nativa no iOS via `-apple-system`, com alternativas `system-ui` em outros celulares. Em `src/styles/ios-mobile.css` a variável `--planora-ios-font` e o seletor mobile `body, body *` uniformizam textos de todas as páginas, incluindo elementos Radix portaled. Dados técnicos em code/pre/font-mono utilizam SF Mono/fallback monoespaçado. Não adicionar arquivos licenciados de fontes Apple ao repositório.

Testes de escopo e de fonte computada em login, shell, notificações, selects, wizard e WebKit iPhone foram adicionados. Desktop >=768px não recebe variável/tipografia novas. **CI/build/Playwright ainda não executados nem homologados nesse ambiente; não alegar conclusão de QA.**

---

## Implementação aprofundada Apple-like no celular (PR #157 · 21/11/2026)

O pedido posterior foi aproximar ainda mais o design dos padrões atuais de iPhone em **todas** as telas existentes sem alterar qualquer apresentação de PC. Foram consultados Apple HIG (tab bars, materials, sheets, buttons), documentação shadcn Drawer e skill público frontend-design da Vercel Labs. Não houve instalação de dependências nem geração de imagens.

Alterações na branch `fix/ios-mobile-responsive-header-all-pages-20261121`: `MobileTabBar` com state no ícone, material de navegação translúcido, CSS de conteúdo agrupado e tipografia nativa nas oito páginas do Superadmin e detalhes; login, tenant, convites, equipe e notificações harmonizados; dialogs portaled e wizard como bottom sheets com safe areas. Toda regra CSS permanece dentro de `@media (max-width: 767px)` ou breakpoints menores. Os handlers, rotas e permissões ficam intactos; desktop 768px+ não recebe novos estilos. Tests E2E mobile/WebKit/iPhone adicionados; regressões estáticas aprimoradas.

**Status de QA:** inspeção de fonte e verificações estáticas feitas; nenhum npm build/Playwright/CircleCI executado neste ambiente devido ao DNS `github.com` indisponível no container. PR #157 continua DRAFT e não foi mergeada. Não declarar homologação visual até obter artefatos reais.

---

## Estado atual: responsividade iPhone e notificações (PR #157 · 21/11/2026)

A PR **#156 foi integrada à main** no squash `f557a8999e2edec89113adcc84f5381dbc145698`. A PR **#157** utiliza a branch `fix/ios-mobile-responsive-header-all-pages-20261121` e implementa a correção pedida após teste em iPhone: o sino estava sem fundo porque o gatilho Radix `SheetTrigger asChild` muda o `data-slot`; o CSS só contemplava `button`. O novo seletor abrange ambos com a mesma superfície Liquid Glass e alvo 44px.

Revisados os breakpoints de cabeçalho/títulos (<=400px), avatar (640–767px), KPIs de Visão Geral/Relatórios/Financeiro (<=359px), paginação e cabeçalho do `TenantWorkspace` (<=480px), min-content de cartões, texto e formulários; desktop >=768px preservado. E2E em `tests/e2e/ios-mobile.spec.ts` percorre sete rotas em cinco larguras e verifica sino, scroll e cabeçalho do usuário de empresa. Testes estáticos adicionais em `tests/ios-mobile-visual.test.mjs`. **Testes escritos, não rodados aqui** porque o ambiente local não acessa Github; CI remoto não confirmado. PR #157 draft, não mergear sem evidência.

Os registros abaixo sobre o estado DRAFT da PR #156 são históricos anteriores ao seu merge.

---

## Bugs corrigidos no mobile da PR #156 (21/11/2026)

Após auditoria do próprio código, corrigidos o foco/clique invisível da tabbar durante digitação (`visibility:hidden`), ausência de botão fechar no menu Mais (novo controle mobile de 44px) e alvo de toque 16px no fechamento do centro de notificações (44px). Estendido o tamanho mínimo de `icon-lg`. Testes `ios-mobile.spec.ts` agora verificam foco, fechamento de menu/notificações e fluxo completo da lista mobile com empresa sintética criada no wizard, estrutura, desativação e detalhes. Foram corrigidos regex de rota e serialização de DOMRect nos testes. Todos os commits estão na mesma PR #156, ainda **DRAFT** e sem homologação real de Chromium/WebKit/CircleCI. A `main` permanece intacta visualmente.

---

## Gate de testes iPhone/WebKit para PR #156 (21/11/2026)

Incluído `webkit-iphone` (`devices["iPhone 15"]`) em `playwright.compat.config.ts`, testes mobile/desktop em `browser-compat.spec.ts`, capturas reais programadas com `testInfo.attach` (6 cenários Chromium/desktop e 2 WebKit/iPhone). A CircleCI `planora-ci` já executa test:e2e e test:compat e publica `test-results` e `playwright-report`; arquivos de imagem existirão somente após o job. **Não foi possível executar aqui:** checkout do GitHub privado falha em DNS, sandbox Vercel 402 (cota Hobby esgotada até 01/12/2026), CI GitHub status 403. `main` não foi alterada; PR draft deve permanecer não mergeada até CircleCI verde no HEAD e inspeção de screenshots. Documento: `docs/IOS_MOBILE_VISUAL_2026-11-21.md`.

---

## Revisão de fidelidade iOS 27 (21/11/2026)

A PR #156 agora cobre portais Radix de diálogo, select e dropdown (CSS móvel não alcançava esses componentes), tela Segurança em linhas agrupadas somente mobile, menu Mais grouped, switches 51x31px, segmentos e Liquid Glass restrito às barras, com base em Apple HIG/WWDC26 iOS 27. Navegação desktop da Segurança foi restaurada no próprio componente. Ainda **não homologado em build/Playwright/Safari/CircleCI**. Leia `docs/IOS_MOBILE_VISUAL_2026-11-21.md`.

---

## Retomada • Visual iPhone apenas no mobile (21/11/2026)

Branch `style/ios-mobile-only-superadmin-20261121`: pedido de visual mobile inspirado em Apple iOS sem qualquer alteração de desktop. Cartões agrupados mobile em Empresas preservam ações e a tabela PC; teclados escondem tabbar e acessibilidade usa 44px, alto contraste e transparência reduzida. Barra de 5 destinos (incluindo Mais → sidebar original), CSS escopado até 767px, cabeçalho responsivo **único** (evita notificações duplicadas), login/tenant/wizard/notification sheet adaptados, safe areas. PC mantém sidebar Efferd, cor branca e zoom 1.05. Detalhes e fontes: `docs/IOS_MOBILE_VISUAL_2026-11-21.md`. Testes adicionados, npm/Playwright/CircleCI ainda não comprovados verdes. Não promover a `main` sem gate.

---

## Retomada · Revisão do Superadmin e operação local (21/11/2026)

Branch `fix/superadmin-e2e-maintenance-20261121` baseada no PR #154. Reproduzidos seis defeitos. O formulário envia somente na revisão final. O contador de notificações descarta resultados anteriores ao último aplicado. A rota Financeiro aceita `page` e `limit` numéricos explícitos. Cancelamentos já aplicados preservam histórico e prazo. A API executa a retenção a cada 15 minutos sem depender de logins. O backup offsite confirma a correspondência do arquivo específico com o Rclone. Testes de navegador foram executados em Chromium 153 headless com configuração local temporária, com reexecuções direcionadas após os ajustes. A prova de backup usou dois diretórios locais e restauração com dados sintéticos. Compatibilidade Firefox/WebKit, provedor de backup real e CircleCI remoto seguem pendentes.

## Retomada · Consistência do CSV (21/11/2026)

Branch `fix/company-csv-consistent-download-20261121` sobre PR #153. Reproduzidos dois defeitos de exportação: edição simultânea removia linha de CSV que aguardava a rede e data legada inválida interrompia o download após os cabeçalhos. `server/integrations.mjs` mantém a consulta em uma conexão SQLite de leitura separada nos bancos persistentes e preserva linhas com datas inválidas. Em memória, a visão é capturada sincronicamente antes de enviar a resposta. `server/app.mjs` encerra a conexão após erro inesperado se a resposta já começou. Verificação com 242 testes principais, 22 Playwright de API, 9 de modo produção, 4 de recuperação e 7 de estresse. Instalação, build, lint e auditoria de dependências de produção passaram. Teste visual bloqueado ao iniciar o Chromium. CircleCI remoto pendente.

## Retomada · Consistência de avaliações e recuperação (21/11/2026)

Branch `fix/billing-consistency-audit-20261121` sobre PR #152. Três regressões reproduzidas por HTTP e corrigidas: repetição do cadastro reportava avaliação vencida até o processador de expiração rodar, avaliação podia substituir cortesia vigente e identificadores da prorrogação com tipo incorreto passavam pela coerção implícita da regex. O cadastro reutiliza o estado efetivo da licença. A proteção de licença vigente fica na transação de assinatura e retorna `LICENSE_ALREADY_ACTIVE` (409). A validação de recuperação exige UUIDs em strings e retorna `INVALID_RECOVERY` (400). Validação local com 240 testes Node, 22 Playwright de API, 9 de produção, 4 de recuperação, 7 de estresse, build, lint e auditoria npm de produção. Testes visuais e CircleCI remoto pendentes.

## Retomada · Avaliação inicial e notificação financeira (21/11/2026)

Branch `fix/initial-trial-billing-notification-20261121` sobre PR #151. `createCompany` inseria `subscription.trial_started` diretamente sem chamar `notifyBillingEvent`, faltando aviso financeiro. Corrigido em `server/admin.mjs` dentro da transação existente. Testes HTTP demonstram entrega exclusiva a owners ativos com preferência habilitada, replay sem duplicação e rollback ao falhar inserção de notificação. Node 237/237, produção 9/9, recovery 4/4, stress 7/7, build/lint passaram. CircleCI e testes visuais não verificados. Não é envio externo nem homologação de produção.

## Retomada · Auditoria da fila de recuperação (21/11/2026)

Branch `fix/billing-recovery-repeat-suspension-20261121`, sobre PR #150. Confirmada falha: a chave `company_id,kind,period_end` tratava a segunda suspensão após carência como duplicada. Avisos `access_suspended` passam a usar o prazo efetivo de acesso em `period_end`; demais tipos continuam usando o fim original. Para dados legados, aviso indexado pelo prazo anterior com `created_at` no ou após o prazo estendido é tratado como já registrado; não é possível distinguir perfeitamente históricos antigos ambíguos. Testes reproduzem suspensão, prorrogação, nova suspensão, replay e compatibilidade legada. Fila continua local, sem transporte. Visual não alterado; CircleCI e navegador não verificados.

## Retomada · Otimização do Superadmin (21/11/2026)

Branch `perf/superadmin-notifications-overview-20261121` baseada no PR #149. `server/notifications.mjs` busca destinatários e preferências em uma única consulta e reutiliza INSERT; teste dedicado valida categorias, destinatários, usuários inativos, preferências, duplicação e rollback. `server/admin.mjs` reutiliza formatadores UTC; comparação integral antes/depois em quatro datas resultou idêntica. Benchmark sintético local: 500 destinatários, 14 rodadas, mediana 23,43 → 6,96 ms; 1.000 chamadas do resumo 481,08 → 186,04 ms. Não extrapolar para produção. Verificados: 233/233 Node, produção 9/9, recovery 4/4, stress 7/7, 22/22 E2E API, build/lint. E2E visual bloqueado por Chromium/socket do ambiente; CircleCI HEAD não verificado. Sem alterações de visual nem homologação de produção.

## Retomada · Auditoria de migração e compilação (21/11/2026)

Na branch `fix/verify-v16-backup-tests-20261121`, após a primeira correção foram reproduzidas e corrigidas mais três expectativas antigas de migração v15. Compilação falhava em `platform-invitations-panel.tsx` devido a comparação duplicada após narrowing; mantida a proteção externa, removida a condição interna redundante. Validação: 232/232 testes Node, produção 9/9, recovery 4/4, stress 7/7, 22/22 E2E de API, build, lint e npm audit de produção sem vulnerabilidades. E2E visual não completado: Chromium Playwright ausente e Chromium do sistema encerra por `socket() Operation not permitted`; sem confirmação CircleCI no SHA final. Nenhuma declaração de homologação visual ou de produção.

## Retomada · Correção dos testes de migração v16 (21/11/2026)

Na branch `fix/verify-v16-backup-tests-20261121`, dois testes falhavam porque esperavam apenas as migrações 1–15, embora a main inclua a v16. Atualizados para incluir a v16; o teste de backup criptografado também verifica notificações e preferências restauradas. `node --test tests/admin-hardening.test.mjs tests/stress/recovery-concurrency.test.mjs`: 8/8 passaram em Node 24.22.3 com cópia parcial das fontes do HEAD `d0f6bab5`. Suíte completa, build, E2E e CircleCI do HEAD final não verificados.

## Complemento da auditoria: timeout e reprocessamento seguro (20/11/2026)

`src/lib/auth-client.ts` agora aceita sinal de aborto opcional em `request()` e usa `AbortSignal.timeout(45_000)` apenas na criação de empresas. Erro de timeout vira `AuthApiError('TIMEOUT')`; a API pode ter concluído o cadastro apesar da perda de resposta. O wizard mantém exatamente o mesmo payload/idempotencyKey no retry, e o backend no replay devolve os dados de avaliação existentes sem duplicar assinatura nem reexpor convite. Não confundir timeout da requisição com prova de falha no backend. Build/CI runtime pendentes.

---

## Retomada • Auditoria de PR #147 e defeitos resolvidos (20/11/2026)

A pedido do proprietário, revisão profunda de `style/company-wizard-illustrated-steps-20261120`. **Backend alterado nesta rodada também** em `server/admin.mjs` para validar telefone com 8–15 dígitos reais (cadastro e edição) e devolver `initialTrial` já existente em replay idempotente, sem duplicar licença/convite. Frontend `create-company-dialog.tsx`: import `Check` corrigido, estado vazio de imagens DrawKit externas, nome normalizado, foco ao campo inválido, plano resetado após concluir, erros de API por etapa, conflito de idempotência sem retry cego. UI shadcn `src/components/ui/dialog.tsx` agora aceita `showCloseButton`, usado para ocultar X no modal de processamento e bloquear Escape/outside durante inFlight. Atualizados E2E e `tests/company-wizard-layout.test.mjs` + HTTP `tests/company-creation-workflow.test.mjs`. Thumbnails DrawKit e hotlink requerem autorização explícita para uso comercial da própria imagem de preview (licença geral não garante), conforme `docs/COMPANY_CREATION_WORKFLOW.md`. Não fazer merge sem gate CircleCI verde no HEAD e execução de build/Playwright; **QA runtime ainda indisponível**.

---

## Retomada • Wizard de criação com painel ilustrado (20/11/2026)

Branch `style/company-wizard-illustrated-steps-20261120`, a partir do merge da PR #146 (`0fde5f93`). O modal grande agora divide 46% à esquerda para uma **ilustração EXTERNA dinâmica do catálogo DrawKit** e 54% à direita para **cinco etapas** (Produto, Empresa, Responsável, Plano, Revisão), com progresso, volta/avança, validação por etapa, miniatura mobile e foco por etapa. Os quatro SVGs caseiros desta branch foram removidos a pedido do usuário; substituídos por quatro imagens remotas DrawKit em `src/components/superadmin/create-company-dialog.tsx`, usando CDN oficial, HTTP 200 AVIF verificado. Food tem imagem da coleção dedicada *Food & Restaurant Illustrations*. Dependência de internet/CDN documentada. Produtos futuros oferecem somente *prévia visual*, mas seguem desabilitados para criação; Food único provisionável. Preservado `create()` atual (in-flight → sucesso real, erro/retry com mesma chave e convite único), sem mudanças em backend/plano/MFA. E2E `tests/e2e/superadmin.spec.ts`, `tests/e2e/company-create-wizard.spec.ts` e `tests/e2e/responsive-and-resilience.spec.ts` ajustados; novo `tests/company-wizard-layout.test.mjs`. Documentar status de QA e não mesclar antes do gate CircleCI. Detalhes: `docs/COMPANY_CREATION_WORKFLOW.md`.

---

## Retomada • Modal quase-página "Criar empresa" + seleção de plano (20/11/2026)

Branch `feat/company-creation-workflow-20261120` sobre `main` `f6c2947`. Reescrito `src/components/superadmin/create-company-dialog.tsx` (Dialog shadcn 1120px, RadioGroup produtos, Field/Input, Select planos reais, resumo, etapa in-flight e sucesso/erro, convite único). Backend `server/admin.mjs` aceita opcional `planCode` para platform owner e inicia avaliação técnica 14 dias com snapshot de versão na **mesma transação** de empresa/workspace/convite. Criado GET `/api/admin/billing/plans` read-only, cliente tipado, `src/components/ui/radio-group.tsx`. Produtos futuros desabilitados por não existirem. Testes `tests/company-creation-workflow.test.mjs`, `tests/e2e/company-create-wizard.spec.ts`, `tests/e2e/superadmin.spec.ts`, `tests/companies-ui.test.mjs`, `tests/superadmin-ui.test.mjs` atualizados. Exceção de branding Food válida exclusivamente no seletor. **Não afirmar build/CI/Playwright/testes rodados até execução real.** Guia: [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).

---

## Retomada • Central de notificações Superadmin (20/11/2026)

Branch `feat/superadmin-notification-center-20261120`: pedido expresso de sistema completo de notificações shadcn e pesquisa de skills. Implementação de `server/notifications.mjs`, migração v16 em `db.mjs`, GET/PATCH/POST privados em `app.mjs`, fontes auditáveis de empresas, equipe, segurança, planos, licenças e fila de recuperação, Inbox por administrador com status e preferências, novo `src/components/notification-center.tsx` no sino `AppHeader` via Sheet shadcn/Radix + Switch shadcn, mobile e polling 30s. Testes `tests/notifications.test.mjs` e `tests/e2e/notifications.spec.ts`. Sem gateway de envio externo, WebSockets, dados fictícios ou Food. Detalhes canônicos: [NOTIFICATIONS.md](NOTIFICATIONS.md). Migração deve ser testada com banco legado; CircleCI `planora-ci` verde no commit exato antes de merge. **Não foram executados npm/build/Playwright/CI (sandbox remoto sem cota)**.

---

## Retomada • Corrigir SOMENTE o mobile de Equipe administrativa (20/11/2026)

O usuário esclareceu após PR #143 que **não queria modificar o layout desktop**, e sim deixar a tela mobile utilizável. A branch `fix/team-mobile-only-layout-20261120` restaura os dois componentes TSX `platform-team-page` e `platform-invitations-panel` à base de layout da `main` anterior à PR #143 (`016cf37`), adicionando classes Tailwind **somente abaixo de sm**. No celular: ação convidar e vincular em largura total, atualizar ícone alinhado à direita, KPIs mais compactos, listas com padding menor, estado vazio/diálogos reduzidos. Em desktop: tabelas shadcn xl e organização histórica intactas. E2E de tabela restaurados + novos testes 320/375/390 e desktop. **Não alegar build/Playwright/CircleCI verde até execução real.**

---

## Retomada • Equipe administrativa horizontal conforme orientação (20/11/2026)

Branch `style/team-two-column-desktop-20261120`: usuário rejeitou layout empilhado. Exigiu métricas esquerda e ações direita na mesma faixa, com os painéis `Pessoas e cargos` e `Convites administrativos` lado a lado logo abaixo. Frontend em dois grids responsivos a partir de lg; listas/cartões compactos em ambas colunas, sem tabela que causaria overflow. Testes E2E de equipe e convites alterados para localizar membros por `data-team-member` e convites por `data-invitation-recipient`, e checagem de bounding boxes em desktop. Sem APIs/backend. **Não afirmar QA executado; CircleCI pendente e Sandbox Vercel bloqueado por cota.**

---

## Retomada • Redesign mobile da Equipe administrativa (20/11/2026)

Branch `style/team-mobile-first-ux-20261120`: usuário enviou screenshot da página Equipe e pediu corrigir aparência estranha e péssimo mobile. Refatorados `platform-team-page.tsx` (header de ações mobile, KPIs 2-col, cartões para membros até xl e tabela em xl) e `platform-invitations-panel.tsx` (sem CTA duplicado, estado vazio compacto, filtro apenas quando aplicável, cartões para convites até xl e atualização por ícone acessível), mantendo fluxos de segurança/roles. `tests/e2e/platform-team.spec.ts` recebeu teste 375px e `tests/e2e/platform-invitations.spec.ts` seletor de refresh ajustado. `tests/platform-team-ui.test.mjs` ganhou regras de responsividade. Vercel Sandbox responde 402 por limite Hobby até 01/12/2026; CI e testes executáveis **não confirmados**. Não mesclar até validar conforme AGENTS.md.

---

## Retomada • Equipe administrativa shadcn sem cards extras (20/11/2026)

Na branch `style/platform-team-shadcn-modal-cleanup-20261120`, o usuário pediu para remover da interface Equipe administrativa **Permissões da plataforma** e **Últimas alterações**, deixar os componentes shadcn verdadeiros e arrumar os modais. `src/components/superadmin/platform-team-page.tsx` mantém indicadores, tabela, busca, edição de cargo, revogação e vínculos, mas não renderiza os dois cards. Modal de vínculo/cargo/revogação agora compõe `Dialog`, `Field`, `FieldLabel`, `FieldError`, `Avatar`, `Separator` e exibe erro próprio dentro do modal. `platform-invitations-panel.tsx` harmoniza modal de convite, confirmação e revogação com a mesma linha, preservando OTP de WhatsApp e nenhuma mudança de API/backend. Alterados testes estáticos e E2E; inspeção estática aprovada, **build/lint/Playwright/CircleCI ainda pendentes**. Não afirmar homologação até executar os gates do `AGENTS.md`.

---

## Retomada • Polimento visual do Superadmin (20/11/2026, PR em revisão)

Branch `style/superadmin-visual-polish-20261120` baseada em `main`, com mudanças **apenas de frontend** em `integrations-page.tsx`, `security-page.tsx`, `platform-team-page.tsx` e `billing-page.tsx`. O usuário pediu que as quatro páginas pareçam com Visão geral, Relatórios e Empresas, mantendo funções. Unificados títulos 22 px, cards shadcn brancos/compactos, accent verde restrito, listas/tabelas neutras; reduzidos hero e mosaicos genéricos. Consultadas 20 skills, documentadas em `docs/SUPERADMIN_UI_POLISH_2026-11-20.md`. Verificada estaticamente a presença de ações e nomes esperados por E2E; `npm test`, lint, build, E2E, CircleCI e QA visual **não executados** nesta branch até o momento. Não mesclar sem validação.

---

## Retomada • Recovery + gestão de planos, 20/11/2026

Branch `feat/billing-recovery-plan-management-20261120` derivada da PR #137, que depende da PR #136 (segurança). v14 introduz `server/billing-recovery.mjs` e fila local `billing_recovery_notices`, prorrogação controlada de 7 dias autorizada por owner, timer para avisos e expiração sem delete. v15: planos editáveis `server/billing-plans.mjs`, versões imutáveis `billing_plan_versions`, migração atômica `billing_subscriptions.plan_version_id`; novos códigos e arquivamento compatível com contratos históricos. UI `src/components/superadmin/plan-manager.tsx`, pequena ação de grace e seletor de planos na página `/superadmin/billing`; `src/lib/auth-client.ts` tipado.

**QA**: testes `billing.test` (11), `billing-http.test` (4), `billing-recovery.test` (5), `billing-plans.test` (6), `billing-management-http.test` (3): **30/30 específicos verdes no sandbox Node24** após correção de sintaxe e ordenação. Sem gateway, webhooks, envio de aviso, Food operacional, build/lint/E2E integral ou CircleCI HEAD confirmado. Regressão nova \`tests/billing-legacy-migration.test.mjs\` e ensaio com antigo módulo v13 passaram, preservando histórico e FK; restore criptografado em produção ainda é gate de merge. Build e lint frontend PASS no sandbox Node24. \`npm test\` integral encontrou expectativa antiga 1–12 no teste admin-hardening, ajustada para 1–15 mas ainda sem repetição final da suíte integral. Leia `docs/BILLING_RECOVERY_AND_PLANS_2026-11-20.md`.

---

## Retomada • Planos e assinaturas comerciais (20/11/2026)

Branch `feat/superadmin-subscriptions-pricing-20261120` **empilhada sobre** `fix/security-authz-race-audit-20261120` da PR #136. Novo schema v13 em `server/db.mjs`; `server/subscriptions.mjs` adiciona catálogo Core/Pro/Prime (79,90/149,90/249,90 mensais), lógica de licença com trial único de 14 dias e cortesia manual de 30 dias, expiração/cancelamento sem apagar empresa, cálculo temporal fail-closed e validação de owner+sessão+MFA dentro de transação. API `GET /api/admin/billing`, `POST /api/admin/billing/subscriptions`; nova interface shadcn `src/components/superadmin/billing-page.tsx` via `/superadmin/billing`; types/cliente `src/lib/auth-client.ts`. Unidade 11/11, HTTP 4/4 no sandbox Node24. **Pagamento, gateway, webhooks, MRR real, limites Food, produção e CircleCI não implementados/homologados**. Doc detalhado `docs/BILLING_PLANS_2026-11-20.md`. Não alegar release pronto, não mexer em main até revisar PRs e CI no SHA exato.

---

## Retomada • Auditoria de segurança adversarial (20/11/2026)

Foi criada a branch `fix/security-authz-race-audit-20261120` a partir da `main` `b1ed6029928355595787c27d818b6d9530bc64bf`. Descoberta reproduzida: janela TOCTOU entre `requireSuperadmin` e escrita SQLite em CRUD/admin/team/provisionamento. Correção: checagem de papel, estado ativo e MFA obrigatório (produção) dentro da transação. Também foram endurecidas verificações de owner de plataforma e permissões de arquivos SQLite (modo 0600 / O_NOFOLLOW). Regressões específicas em `tests/security-authz-race.test.mjs`, `tests/security-platform-mfa-tx.test.mjs`, `tests/sqlite-file-permissions.test.mjs`. Um fixture de migração que usava 'user' para simular admin foi ajustado em `tests/team.test.mjs`.

Verificação final conjunta em sandbox concluída após a correção SQLite: **151/151 Node** (incluindo 18 novos casos), **9/9 produção**, **7/7 stress**, **4/4 recovery**, **53/53 E2E**, **4/4 navegadores**, build/lint/audit PASS (zero vulnerabilidades reportadas). É evidência do código auditado em sandbox, **não** aprovação do CircleCI remoto nem certificação de implantação em produção. CircleCI SHA exato, Meta real, restore offsite e TLS publicado continuam pendentes. Leia `docs/SECURITY_DEEP_HOMOLOGATION_2026-11-20.md`. Abrir PR rascunho e **não mesclar** sem gates remotos.

---

## Retomada • Central de Segurança Superadmin (branch em revisão, 19/11/2026)

Branch `feat/superadmin-security-center-20261119` empilhada sobre `fix/planora-ultra-audit-20261119`, ainda fora da `main`. A página `/superadmin/security` foi reconstruída com resumo de MFA/recuperação/sessões, visual branco shadcn, erro seguro quando o status MFA falha, senha com confirmação, botão de revogação global de sessões com confirmação e senha/MFA (API existente), e WhatsApp desabilitado até confirmar o status MFA. Os recursos permanecem dependentes de autenticação real do servidor, sem habilitar Food operacional.

**Validação em sandbox no commit 46368e2a:** 133/133 Node, 9/9 produção simulada, 7/7 estresse, 4/4 recovery, 53/53 E2E integral (inclui 6/6 novos), 4/4 cross-browser; build, lint e audit PASS, zero vulnerabilidades reportadas. CircleCI remoto não verificável pelo conector atual (403), e Meta/HTTPS/backup offsite reais não homologados. O pedido posterior do proprietário para integrar à `main` não representa homologação de produção. Veja [QA_SECURITY_CENTER_2026-11-19.md](QA_SECURITY_CENTER_2026-11-19.md).

---

## Retomada: terceira auditoria adversarial • 19/11/2026

Branch de correções `fix/planora-ultra-audit-20261119` baseada em `fix/planora-deep-audit-20261119` (PR #132). Revisão encontrou **três classes de falhas confirmadas**: (ULTRA-01) `acceptPlatformInvitation` podia **COMMITAR usuário superadmin/owner** criado antes de o convite expirar e depois devolver `INVITE_UNAVAILABLE`, sem rollback; remediado com exceção interna transacional; (ULTRA-02) endereços com caracteres invisíveis de controle passavam na normalização; (ULTRA-03) timestamp igual e UUID aleatório invertiam a cronologia de eventos do Superadmin. Os testes falharam antes e passaram depois: `tests/platform-invitation-atomicity.test.mjs`, `tests/email-boundaries.test.mjs`, `tests/platform-audit-order.test.mjs`.

QA: **133/133 Node**, **47/47 E2E**, **4/4 browsers**, **9/9 produção**, **4/4 recovery**, **7/7 stress**, build/lint/npm audit PASS em sandbox. Não houve teste real com Meta, CircleCI no SHA exato não comprovado. Acesse [auditoria completa](SECURITY_AUDIT_ULTRA_2026-11-19.md) para raízes, provas e limites. Ordem de integração planejada #129 → #130 → #131 → #132 → PR nova desta auditoria. NÃO MERGE sem CI real verde, revisão, ambiente de homologação e requisitos operacionais. Planora Food continua congelado.

---

## Retomada • auditoria adversarial de convites e segurança (19/11/2026)

Branch `fix/planora-deep-audit-20261119`, derivada de `feat/platform-admin-invitations-shadcn-20261119` (**PR #131**, que depende de #130 e #129). Dez testes adversariais **falharam na implementação anterior e passaram após correção**: convites antigos reanimados após rebaixamento/restauração de owner, revogação/reconcessão do owner e promoção/revogação direta do destinatário; links ainda ativos após logout-all, troca de senha, ativação/desativação de MFA e rotação de recuperação; perda do e-mail da auditoria após retenção; apagamento prematuro de quota de envio de OTP por rotina WhatsApp.

Código em `server/platform-invitations.mjs`, `platform-team.mjs`, `app.mjs`, `cli.mjs`, `whatsapp.mjs`. Testes em `tests/platform-deep-audit.test.mjs`; documento [SECURITY_AUDIT_COSMIC_2026-11-19.md](SECURITY_AUDIT_COSMIC_2026-11-19.md). QA: `npm test`, produção 9/9, backup 4/4, stress 7/7, build, lint, npm audit e Playwright E2E principal: **PASS**. Compatibilidade cross-browser repetida em novo sandbox: **4/4 PASS**. Testes E2E integrais **47/47 PASS** e `npm test` novamente exit 0. CircleCI para SHA final continua sem confirmação. **Nenhum merge em main; CI remoto e Meta real pendentes.**

---

## Retomada • convites administrativos da plataforma v12 (19/11/2026)

Branch `feat/platform-admin-invitations-shadcn-20261119`, criada **sobre PR #130** (`feat/platform-admin-team-shadcn-20261119`), que por sua vez depende da **PR #129**. Nova migração v12 `platform_admin_invitations`; serviço `server/platform-invitations.mjs`; API `/api/admin/team/invitations` + `/api/platform/invitations/{preview,otp/start,accept}`; novas telas shadcn `platform-invitations-panel.tsx` e `accept-platform-invitation.tsx`; hash `#platform-invite=`; integração da criação/listagem no `platform-team-page.tsx`, client tipado `src/lib/auth-client.ts`. **Não está na main, nem publicada**.

**QA isolada v24.22.3:** `npm test` 118/118, produção simulada 9/9, recovery 4/4, stress 7/7, E2E dirigido 2/2 e suíte E2E integral PASS (exit 0), TypeScript/Vite e lint PASS. `playwright.config.ts` usa DB temporário aleatório por runner. Registro em [QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md](QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md). Meta Cloud API **real não testada**, necessidade de validar templates e credenciais fora do repo. Fluxo de convite é **manual pelo link copiado**, sem envio automático de e-mail. Aceitação de pessoa nova exige OTP oficial Meta no número informado; contas existentes precisam de login e revalidação; MFA obrigatório ao entrar no Superadmin em produção.

**Ainda não integrar na main:** dependências **#129 → #130 → próxima PR**, gate CircleCI verde no SHA final de cada uma e revisão de segurança/deploy/monitoramento/backup. Food operacional permanece congelado. Consulte [PLATFORM_ADMIN_INVITATIONS.md](PLATFORM_ADMIN_INVITATIONS.md), [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md), [SECURITY.md](SECURITY.md).

---

## Continuidade • nova branch de equipe administrativa de Superadmin (19/11/2026)

**PR #130 aberta**, branch `feat/platform-admin-team-shadcn-20261119` **baseada na branch da PR #129** `feat/verified-owner-onboarding-20261119`, ainda não em `main`. Inclui novos `server/platform-team.mjs`, migração aditiva SQLite v11, API `/api/admin/team` com controle de acesso server-side, senha + MFA para mutações, auditoria e invalidação de sessões, integração ao shadcn/UI `/superadmin/team` e menu `Organização → Equipe administrativa`, permissões `owner|admin|viewer`. O papel viewer não vê criar/editar/desativar empresas, e seus writes são bloqueados no servidor.

**Teste executado em sandbox Node v24.22.3:** `npm test` **110/110**, produção simulada **9/9**, recovery **4/4**, stress **7/7**, Playwright **46/46**, cross-browser **4/4**, build/lint/sintaxe PASS e npm audit **0 vulnerabilidades detectadas**. Registro: [QA_PLATFORM_ADMIN_TEAM_2026-11-19.md](QA_PLATFORM_ADMIN_TEAM_2026-11-19.md). Para provisionar um administrador, criar/verificar uma conta ativa por procedimento independente (por exemplo CLI offline) antes de promover pela interface. **Não existe convite de plataforma ou criação aberta de admin, e não houve implantação em produção.**

**Atenção ao fluxo de merges:** #129 ainda é PR aberta, a PR #130 já está empilhada sobre sua branch. Aguardar CI verde no SHA final de **ambas** e só depois promover separadamente para `main`. CircleCI remoto permanece não confirmado; não fazer merge automático. Preserve o freeze de Food operacional. Ver [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md).

---

## Continuidade PR #129: onboarding do primeiro proprietário (19/11/2026)

**Estado:** `main` contém PR #127 (`8d06c712...`), mas a PR #129 continua aberta e não foi integrada. Novas correções na PR #129: interface segura para replay idempotente sem convite e pré-validação de OTP antes de hashing de senha. Validação executada em Node.js 24.22.3: **103/103 `npm test` integral**, **45/45 Playwright Chromium**, **4/4 cross-browser**, 79/79 backend selecionado, 2/2 interface estática, 9/9 produção simulada, 7/7 stress, 4/4 recovery, `npm ci`, `npm run lint`, `npm run build` e `npm audit --audit-level=moderate` (0 vulnerabilidades), com seis blobs essenciais idênticos aos verificados no sandbox. Veja [QA_OWNER_ONBOARDING_2026-11-19.md](QA_OWNER_ONBOARDING_2026-11-19.md).

**NÃO afirmar release pronto:** o CI remoto CircleCI verde no SHA final, o envio real via Meta e a infraestrutura externa continuam não comprovados. QA local integral **não** é homologação de produção. CI único CircleCI. Sem Planora Food operacional.

## Homologação isolada de correções (19/11/2026, schema v9)

Commit de código validado: `4ed2a22aa436c87858b3747113ec9682be1f0be1`. A cópia isolada em Vercel Sandbox Node.js v24.22.3 teve **139/139 arquivos de código/configuração/testes selecionados comparados por SHA do GitHub**. Resultados reais: **91/91 testes Node**, **9/9 em produção simulada**, **7/7 stress determinístico**, **4/4 backup/recuperação**, **45/45 E2E Chromium**, **4/4 compatibilidade Chromium/Firefox/WebKit/mobile**, `npm run lint` aprovado, `npm run build` aprovado e `npm audit --audit-level=moderate` aprovado (sem alertas).

Reparos incluídos na PR #127: estado concorrente do provisionamento preservado, fila persistente criptografada e idempotente de OTP WhatsApp, resistência à enumeração por latência do provedor, reenvio com backoff, desvinculação com provedor desativado, MFA do Superadmin obrigatório no contexto de produção, limite de hash custoso, dependências de desenvolvimento corrigidas, ESLint como gate no CircleCI, remoção de dependabot GitHub Actions e desafio de vínculo isolado por sessão com migração v9. A `main` permanece intacta.

**Não confundir testes isolados com publicação/homologação real**: o CircleCI remoto do SHA final não foi confirmado; faltam credenciais Meta, envio e recebimento real de templates, infraestrutura HTTPS/offsite, observabilidade e ensaio de incidentes. Nada do Food operacional foi implementado. Produção comercial permanece NO-GO.


## Auditoria e correções P1/P2 (19/11/2026)

A PR #127 recebeu proteção contra race de provisionamento, fila WhatsApp criptografada/persistente com requisição HTTP independente da latência Meta, reuso de OTP pendente, backoff e recuperação após restart; desvinculação offline; MFA obrigatório em produção para superadmins com tela de enrollment; limitação de hash de nova senha, CLI shadcn removida do build, lint e auditoria integral do npm no CircleCI. Confirmar SHA e suites no GitHub; não presumir Meta real, CI remoto verde ou produção. Não implementar Food operacional.

## QA pós-reforço WhatsApp (19/11/2026; código `b03fdedd`)

Em Vercel Sandbox Ubuntu com Node v24.22.3 e **136/136 hashes de código, testes e assets conferidos com a PR**, todos os testes passaram: **83/83 Node**, **9/9 produção simulada**, **4/4 recovery**, **7/7 stress determinístico**, **44/44 Playwright Chromium**, **4/4 compatibilidade entre browsers**, build TypeScript/Vite PASS e `npm audit --omit=dev --audit-level=high` com **0 alertas**. Inclui **10/10 testes específicos de login/vínculo WhatsApp**, sendo dois novos para isolamento da sessão de autorização.

Esses resultados são **do sandbox** e usam um remetente de teste injetado; não atestam mensagem entregue por WhatsApp, integração Meta com credenciais reais, CircleCI remoto verde, deploy nem produção. `main` inalterada, PR #127 aberta.


## Reforço da vinculação WhatsApp (19/11/2026)

A autenticação WhatsApp já estava implementada na PR #127 quando foi solicitada nesta conversa. Nova proteção: desafio de vínculo passa a ser vinculado criptograficamente à mesma sessão que validou senha e MFA na emissão; outra sessão válida não consegue concluir o vínculo, e logout/login invalida o desafio antigo. Dois testes HTTP novos cobrem a proteção. Não há credenciais Meta nem envio real homologado; CircleCI da HEAD precisa de verificação.

## PRIORIDADE: autenticação WhatsApp v7 na PR #127 (19/11/2026)

Nova funcionalidade codificada na branch: server/whatsapp.mjs, endpoints em server/app.mjs, schema 7 em server/db.mjs, interface src/components/whatsapp-login.tsx e src/components/superadmin/whatsapp-security.tsx, tests/whatsapp.test.mjs e E2E. Segurança: vínculo por senha+MFA+OTP de posse do número, login por código mantendo MFA, rate limits e cookie após COMMIT. Sem credenciais Meta oficiais, desativado; não há envio/produção homologados e custos dependem do provedor. QA isolada 81 Node, 44 Chromium, 4 compat, 9 produção, 4 recovery, 7 stress, build/audit produção PASS. CI único **CircleCI**, HEAD remoto ainda não confirmado; main sem merge; Food operacional ainda proibido. [WHATSAPP_AUTH.md](WHATSAPP_AUTH.md) é a referência principal.

## PRIORIDADE DE CI: SOMENTE CIRCLECI (19/11/2026)

Decisão explícita do proprietário: usar **CircleCI**, não GitHub Actions. PR #127 recebeu atualização da configuração `.circleci/config.yml` (log do SHA), remoção do workflow `.github/workflows/auth-check.yml` **na branch**, e documentação atualizada. O CI canônico é `planora-ci` / `planora-quality`. **Ainda não existe evidência de pipeline CircleCI verde da nova HEAD** nesta sessão, pois a conta e os runs privados CircleCI não são acessíveis por conector. Verificar a execução remota no painel CircleCI, e somente depois de verde/revisado fazer merge. **Não investigar nem reintroduzir GitHub Actions.** `main` fica intacta até o merge; sem Planora Food.

## Correção de retenção de convites + regressão focal, 17/11/2026

Após a regressão de identidade, a revisão detectou que `pruneOldData` apagava sessões e eventos de autenticação, mas não convidava à limpeza de `company_invitations` antigas. **Corrigido:** `pruneExpiredInvitations` em `server/store.mjs`, chamado na manutenção de auth e após autorização em `createInvitation` (`server/team.mjs`). Apaga apenas convites expirados há **30 dias ou mais**, sem apagar `tenant_audit`. Adicionados 2 testes em `tests/invitation-retention.test.mjs`; com os testes de auth/equipe/provisionamento/identidade, **21/21 PASS** em sandbox Linux Node 24.22.3. A suíte Node integral e E2E da nova HEAD NÃO foram reexecutadas; sandbox expirou durante ampliação. CI remoto e gates de produção permanecem NO-GO. Documento central [SUPERADMIN_RELEASE_GATE_2026-11-17.md](SUPERADMIN_RELEASE_GATE_2026-11-17.md).

## Atualização de fechamento do Superadmin (17/11/2026, após QA de convites)

Foi adicionado `tests/production/invite-identity.test.mjs` para comprovar a política fail-closed de onboarding em produção: novo cadastro por convite sem identidade verificada recebe 403 sem criar conta nem consumir token; conta existente autenticada pode aceitar link do mesmo e-mail, e Origin forjada não consome convite. **Teste focal executado 1/1 PASS em Vercel Sandbox Node v24.22.3**, sobre cópia do backend e SQLite sintético. As suites anteriores 67/67 Node + 43/43 E2E etc são do commit funcional `6a0de7cd`, NÃO foram reexecutadas na nova HEAD. Consulte `docs/SUPERADMIN_RELEASE_GATE_2026-11-17.md` para inventário e checks remotos/infra/segurança que continuam pendentes. Não houve merge, deploy, credenciais de cliente nem Planora Food operacional.

# Handoff atual do Planora para qualquer IA

## Fechamento de Superadmin: QA e identidade por convite (17/11/2026)

A branch da PR #127 passou por uma nova revisão com as skills de React/Vercel, Apple Design e design engineering. Correção `9f8dedf`: bloqueio em produção para cadastros novos apenas pela posse do link de convite, mantendo contas existentes autenticadas; contrato `selfRegistrationAllowed` e orientação visual. Foi verificado em sandbox Node24: 55/55 testes Node presentes na cópia, build TypeScript/Vite PASS (2.096 módulos), 42/42 E2E Chromium, audit de deps produção 0 vulnerabilidades reportadas, produção 8/8, stress 7/7, recovery 4/4. Há também correção do breadcrumb de Relatórios com novo E2E. **Não extrapolar contagens da cópia parcial para o conjunto inteiro do repositório, nem confundir com CI remoto.** GitHub Actions run `44149476494` falhou em dois jobs sem etapas; CircleCI atual ainda não pôde ser verificado. Consulte [RELEASE_GATE_SUPERADMIN_2026-11-17.md](RELEASE_GATE_SUPERADMIN_2026-11-17.md). **NO-GO em produção e nenhuma operação Food implementada.**

**Data:** 2026-11-17. **Repositório privado:** `socketzdev/planora-erp`. **Nome do produto:** Planora, nunca “Planora 2.0”. **Branch de trabalho v5/v6:** `feat/team-and-workspace-foundation-v6-20261117`. A `main` foi confirmada em `fdb5987b3eefe5cf86cca733a6e60fdf4041dcd9` no início desta tarefa, com PR #126 de isolamento v4 integrado. **V5/v6 ainda não integradas** neste snapshot. **PR #127 aberta, ready for review, ainda sem merge:** https://github.com/socketzdev/planora-erp/pull/127. Não afirmar merge sem verificar. Revalidar no GitHub antes de usar qualquer número/estado deste documento.


## Estado mais recente da fundação, SEM Planora Food (17/11/2026)

**Commit funcional homologado: `6a0de7cd881b9719c995ceef6baff8b0385b0af3`**. Testes reais em Vercel Sandbox Linux com **149/149 hashes verificados, `npm ci` 521 pacotes, `npm test` 67/67, Playwright Chromium 43/43, compatibilidade 4/4, produção 8/8, stress 7/7 (1,3 milhão de checks determinísticos), recovery 4/4, build TS/Vite PASS e audit prod 0 vulnerabilidades reportadas**. Nova regressão auth race foi primeiro comprovada por três testes vermelhos e depois corrigida; backup não reabre destino exclusivo. A evidência detalhada está em [HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md), **que sobrepõe snapshots mais antigos**.

**Bloqueios:** PR #127 permanece sem merge, GitHub Actions no SHA `6a0de7cd` falhou com dois jobs de **0 steps** (nenhum teste executado), CircleCI verde nesta HEAD e em `main` **não verificado**. Produção **NO-GO** sem domínio TLS, backup offsite exercitado, identidade real de convites, monitoramento e revisão independente. **Não implementar Food operacional** até ordem expressa.

## Hardening adicional de backup (17/11/2026, PR #127, SEM Food)

Após a primeira homologação ampla, corrigiu-se `server/backup.mjs`: criação exclusiva `wx` sem fechar e reabrir o destino, protegendo contra janela TOCTOU/symlink tanto em backup quanto em restore; teste de link simbólico/overwrite em `tests/backup.test.mjs`. **Commit funcional mais recente: `eee3f04c122d22083865e4e42eded824866c058d`.** Em segundo sandbox Node 24.22.3: backup/persistência **4/4 PASS**, recovery **4/4 PASS**, stress **7/7 PASS** (1.300.000 checks). Ver [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md). **Não afirmar que `npm test` 63/63, E2E 43/43 e build foram reexecutados após essa correção**; esses números são da base anterior, com QA incremental específico no novo commit. GitHub Actions dessa HEAD não iniciou etapas; CircleCI da HEAD segue não verificado. **Não fazer merge nem iniciar Food** até gates requeridos.

## Homologação final da fundação SEM Food (17/11/2026, PR #127)

**Snapshot de código avaliado: `548c02f65b4e62ea0c400d4af9cca9d1755ed8e7`.** Em sandbox isolado com 134/134 hashes de código/testes/config verificados contra GitHub: `npm test` **63/63**, `CI=true npm run test:e2e` **43/43**, compat Chromium/Firefox/WebKit/mobile **4/4**, produção **8/8**, recovery **4/4**, stress **7/7 (1.300.000 verificações determinísticas)**, build TS/Vite **PASS**, audit de produção **0 vulnerabilidades reportadas**. Detalhes e limites: [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md).

Correções incluídas na PR: token de convite fora de URLs HTTP (POST JSON), único landmark `main` no Superadmin, e testes E2E sincronizados após login/seletores de relatórios não ambíguos. **PR #127 ainda aberta; CircleCI para HEAD final não confirmado; GitHub Actions sem steps; `main` e produção não homologadas.** NÃO iniciar operação Planora Food até solicitação expressa. Próximos passos: CircleCI remoto verde no SHA atual, gates/merge, HTTPS/backup offsite/monitoramento/identidade e validação da `main`.

## Correção de segurança adicional: token de convite (17/11/2026, PR #127)

A prévia de convite deixou de usar `GET /api/team/invitations/:token`, que colocava o bearer token em URLs HTTP potencialmente registradas no reverse proxy. Agora `POST /api/team/invitations/preview` recebe `{token}` no body JSON com verificação de `Origin`. O cliente e os testes HTTP foram atualizados; a rota GET antiga não existe mais. O link inicial continua com fragmento `#invite=TOKEN`, mantido no navegador. **Esta correção não verifica a propriedade do e-mail nem torna o fluxo aprovado para produção**. Não afirmar CI verde nesta nova HEAD sem execução remota confirmada.

## ATUALIZAÇÃO DE RELEASE MAIS RECENTE: CI, merge e produção (17/11/2026)

**Esta seção prevalece sobre números históricos abaixo.** O usuário solicitou verificar CI da HEAD, integrar a PR #127 em `main` e preparar/homologar produção. **O CircleCI verde verificado por captura é do commit antigo `9a49d701cd`**. Status privado da HEAD mais recente não é consultável pelo conector atual (`GitHub get_commit_combined_status` retorna 403); um workflow antigo GitHub Actions segue concluindo `failure` sem executar etapas. **Não declarar merge feito nem produção aprovada.** Revalidar HEAD antes de realizar qualquer mutação.

Realizado nesta rodada:
- Proteção adicional em `server/config.mjs`: `NODE_ENV=production` **recusa `AUTH_HOST` público**, só permite `127.0.0.1` ou `::1`; exigir proxy HTTPS explícito.
- Novo serviço systemd de menor privilégio `deploy/planora-api.service`, modelo de configuração `deploy/planora.env.production.example` sem secrets e topologia Caddy com API em loopback.
- Novo smoke HTTP somente leitura `scripts/production-smoke.mjs`, execução com `npm run smoke:production -- https://DOMINIO_REAL` **apenas quando houver ambiente hospedado**; verifica health, auth anônima, SPA, HSTS, CSP e cache. Não executado em domínio real.
- `npm run test:production`: **8/8 testes PASS**, Linux Ubuntu + Node 24.22.3, cookies Secure/HttpOnly, Origin, proxy, headers, fail-closed, e análises estáticas dos modelos de deploy. O CircleCI passou a executar a suíte por comando separado.
- Verificação de regressão de configuração em quatro testes de backend existentes: **18/18 PASS** (`admin-hardening`, `api`, `security-remediation`, `tenancy`), sem alterar schema/API Food.
- Consulta aos projetos Vercel conectados encontrou ambiente de QA e previews antigos; **nenhuma produção da HEAD atual identificada**, portanto bloqueia smoke e testes TLS reais.

Handoff operacional e gates: [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md), [DEPLOYMENT.md](DEPLOYMENT.md). A bateria funcional mais extensa, em snapshot anterior, está em [HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md](HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md): **60 Node, 39 Playwright, 4 smoke multicross-browser, 4 recovery, 1.300.000 verificações**. **Não repetir esses números como se tivessem sido reexecutados depois das mudanças de produção sem confirmar nova HEAD no CircleCI.**

Pendências reais: (1) confirmação `Success` no CircleCI do último SHA, (2) revisão e merge controlado PR #127, (3) domínio e host com HTTPS, backup offsite, monitoramento, restore drill representativo, pentest/a11y e revisão LGPD. `main` intocada nesta rodada.

## Superadmin: homologação intensiva concluída localmente em 17/11/2026

A PR #127 contém a fundação v5/v6 + gestão administrativa adicional v7. Editar empresa e histórico: `server/admin.mjs`, `server/app.mjs`, `src/lib/auth-client.ts`, `src/components/superadmin/edit-company-dialog.tsx`, `company-activity-history.tsx`.

**Evidência executada no Ubuntu 26.04.1 + Node 24.22.3, commit funcional `2d5364b7df6a1c73c0380745daa3f6d5c7c462c6`**:
- `npm ci`: PASS; `npm test`: **58/58 PASS**; `npm run build`: PASS; `npm audit --omit=dev --audit-level=high`: **0 vulnerabilidades reportadas**.
- `npm run test:stress`: **1.300.000 verificações determinísticas** em 7/7 testes, incluindo rejeição de inputs, mass assignment, UUIDs e 100.000 pares user/tenant; NÃO são 1,3 milhão de sessões E2E.
- `npm run test:e2e`: **30/30 Playwright Chromium PASS**, backend HTTP real; 16 cenários novos de API, 6 de viewport/resiliência, fluxos antigos de login/MFA/empresa/equipe.
- `npm run benchmark:admin`: 100.000 empresas sintéticas em SQLite de memória, overview 55,70 ms e listagem 0,24 ms (medidas locais, não SLA).

**Importante:** o antigo sandbox Amazon Linux falhou na entrada de texto; essa limitação foi superada repetindo a suíte no Ubuntu com Chromium funcional. **GitHub Actions ainda falha antes das etapas** no run 44074149155 (dois jobs, `steps=[]`), exigindo investigação do runner/conta. `main` ainda intacta; PR #127 draft; não afirmar produção homologada nem merge.

Documentação completa e comandos: [HOMOLOGATION_SUPERADMIN_2026-11-17.md](HOMOLOGATION_SUPERADMIN_2026-11-17.md) e [SUPERADMIN_COMPLETION.md](SUPERADMIN_COMPLETION.md). **Faltam CI remoto, restore drill de dados reais, infra HTTPS e pentest externo**.

## Complemento de homologação em disco e multiprocessos

No mesmo dia, foi executada a suíte adicional `tests/persistence-hardening.test.mjs` (**2/2 PASS**) com SQLite WAL persistente: quatro processos escreveram 240 empresas, totalizando 241 cadastros, e verificou-se backup criptografado, restauração integral, FK, auditoria, workspace e rejeição de adulteração/chave incorreta. Também foi executada `tests/stress/recovery-concurrency.test.mjs` (**4/4 PASS**) cobrindo convites/equipe restaurados, 100 provisões em múltiplos processos e 8 processos disputando a mesma idempotency key. **São 6/6 testes adicionais comprovados**, sobre dados sintéticos, não dados reais.

As evidências e o escopo exato estão em [HOMOLOGATION_SUPERADMIN_2026-11-17.md](HOMOLOGATION_SUPERADMIN_2026-11-17.md) e [TESTING.md](TESTING.md). O `npm test` global havia passado **58/58** antes do novo arquivo; a suíte nova foi executada separadamente, portanto **não** afirmar nova contagem global verificada. PR #127 segue draft e CI remoto sem steps. Nada disso homologa produção.

## Resumo executivo

A reconstrução atual **não é o antigo ERP completo**: é uma base limpa Node/SQLite + React/Vite/shadcn com login, Superadmin, empresas, indicadores reais, MFA, backups e equipes por tenant. A nova **v6 cria um workspace técnico isolado e vazio na mesma transação do cadastro** e permite retry para cadastros antigos, mas NÃO entrega operação Food.

**Módulos inexistentes:** PDV, comandas/pedidos, catálogo com CRUD, edição de mesas, cozinha, impressora térmica, pagamentos, financeiro real, billing, autenticação WhatsApp, API externa, app Expo e Agent Gemini. Esquemas vazios de `food_categories` e `food_tables` **não equivalem a módulos**.

## Regras de arquitetura e UI aprovadas

- Frontend: React 19, TS, Vite 8, Tailwind 4, shadcn/ui radix-nova, Efferd Dashboard 3 e Recharts. Fundo branco puro, verde como acento e gradientes internos suaves, organização visual Apple-inspired; **não** pintar o fundo verde nem exibir “Planora Food” no Superadmin.
- Backend: Node 24 recomendado, HTTP/ESM, `node:sqlite` DatabaseSync, SQLite WAL com `BEGIN IMMEDIATE`; nenhum ORM, gateway, JWT, e-mail ou WhatsApp automático.
- Backend é a única autoridade para role e `company_id`. A role Superadmin não bypassa as APIs privadas `/api/tenants/*`.
- Sessões em cookie HttpOnly SameSite=Strict, senhas scrypt, TOTP opcional, Origin exata para mutações, auditoria e idempotência de cadastro.
- Não criar métricas monetárias fictícias nem menus clicáveis para operações ausentes.
- Não fazer merge de mudança funcional com E2E/CI desconhecidos sem avaliação explícita de risco.

## Linha do tempo verificável

- PR #122: base Superadmin endurecida.
- PR #123: documentação canônica e `AGENTS.md`.
- PR #124: CircleCI Free configurado, **mas serviço não foi comprovadamente conectado ou executado**.
- PR #125: Integrações gratuitas manuais WhatsApp click-to-chat e exportação CSV; sem API externa.
- PR #126 **integrado na main**: migração v4 e isolamento lógico com `company_memberships` e `tenant_audit`.
- **v5, branch `feat/tenant-team-roles-invites-v5-20261117` (não integrada):** migração v5 `tenant_role` e convites de token de 256 bits (somente SHA-256 no DB), owner/manager/waiter/cashier/viewer, convites 48h de uso único, novo registro por senha ou login existente, equipe no Superadmin e workspace por membro, revogação e auditoria. Segurança corrigida: revalidar Superadmin ativo no banco em toda mutação de equipe e teste contra ator stale.
- **v6, branch `feat/team-and-workspace-foundation-v6-20261117` (não integrada):** incorpora v5 e migração v6, cadastro automático atômico de workspace, retry para cadastros legados, estado real consultável por membros autorizados e UI shadcn branca. Consulte [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Fluxos implementados nas branches v5/v6

1. Superadmin autenticado cria empresa via `POST /api/admin/companies` com idempotencyKey; a transação agora insere empresa/configurações + workspace técnico e atualiza `setup_status='ready'`.
2. No diretório Empresas → Estrutura, vê dados reais/contagem, membros/convites e o estado `workspace`. Empresas legadas têm botão **Preparar ambiente**, rota `POST /api/admin/companies/:id/provision`.
3. Superadmin convida proprietário por link com fragmento `#invite=TOKEN`. O primeiro proprietário **não** aparece automaticamente. Link enviado manualmente, e-mail de conta nova **não é verificado independentemente**: não usar sem revisão de identidade em produção.
4. Proprietário aceita convite, faz login e acessa “Suas empresas”, gerencia cargos e convida equipe conforme matriz RBAC. Garçom/caixa não gerenciam membros.
5. `GET /api/tenants/:id/workspace` mostra ao membro ativo que a fundação técnica foi preparada, com contagens verdadeiras (inicialmente zero). Não libera atendimento, impressão ou caixa.

**Sentidos indispensáveis:** `company.status='active'` é cadastro habilitado; `company.setup_status='ready'` significa bootstrap técnico de estrutura, **não** restaurante operando; `platform='food'` é campo técnico legado, sem branding no Superadmin. `company_provisioning.status` representa a tentativa/consistência do workspace, sem filas externas.

## Onde alterar

| Necessidade | Arquivos |
|---|---|
| Rotas/API | `server/app.mjs`, `docs/API.md` |
| SQLite + migrations | `server/db.mjs`, `docs/DATABASE.md` |
| Criar empresa/admin | `server/admin.mjs` |
| Provisionamento v6 | `server/provisioning.mjs`, `docs/WORKSPACE_PROVISIONING.md` |
| Autorizações tenant | `server/tenancy.mjs`, `docs/TENANCY.md` |
| Equipes v5 | `server/team.mjs`, `docs/TEAM.md` |
| Cliente HTTP tipado | `src/lib/auth-client.ts` |
| Login/convite | `src/App.tsx`, `src/components/tenant/accept-invite.tsx` |
| Funcionários | `src/components/tenant/team-management.tsx`, `tenant-workspace.tsx` |
| Estrutura no Superadmin | `src/components/superadmin/company-isolation-dialog.tsx` |
| Testes v5/v6 | `tests/team.test.mjs`, `tests/provisioning.test.mjs`, `tests/e2e/team.spec.ts` |
| Testes existentes | `tests/*.test.mjs`, `tests/e2e/*.spec.ts` |

## Evidência executada na branch v6, 2026-11-17

Testes em Vercel Sandbox Node 24 com fontes de texto do repositório privado:

| Comando | Resultado |
|---|---|
| `node --test` dez famílias de auth/admin/tenancy/team/provisioning/integrations | **46/46 PASS** |
| `npm ci --no-audit --no-fund` | PASS |
| `npm run build` (TypeScript + Vite) | PASS, 2.092 módulos |
| `npm test` | **55/56 PASS**, único teste interrompido por ausência na cópia de `public/illustrations/sidebar-highlight.webp` binário; não foi possível transferir esse arquivo pelo conector GitHub |
| `npm run test:e2e` | **NÃO executado**; sandbox encerrou durante a preparação do Chromium |
| `npm audit --omit=dev --audit-level=high` | **NÃO executado** no HEAD v6 |
| CI remoto em HEAD final | **Não verificado**; problema histórico de runner GitHub continua sem confirmação de solução |

Os testes e build acima valem para o snapshot do sandbox **antes das duas últimas correções de limpeza de estado UI**, que ainda precisam de revalidação no HEAD final. Não dizer “todos os testes passaram”, “UI homologada”, “PR integrada” ou “seguro para produção”. Nenhuma migração v6 ocorreu em banco real de cliente.

## Próximos passos mandatórios

1. Confirmar SHA/branch e revisar a PR v5/v6; executar `npm ci`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high` e `npm run test:e2e` **no HEAD final** com **todos os arquivos binários originais**.
2. Playwright em Chromium: criar empresa → Estrutura pronta e vazia → convite owner → cadastro → equipe → consulta workspace; falha de rede, 390/768/1440px, Escape/teclado, estados desativados, proteção de permissões, retry de empresa legada.
3. Backup verificado/restauração em cópia de DB persistente v4/v5 → v6; concorrência entre processos de escrita e observabilidade.
4. Corrigir CI remoto sem runner, evitar bypass de gates e só então considerar merge à `main`.
5. Após isso, iniciar **Planora Food operacional**: contrato de categorias/produtos, mesas, comandas, PDV e impressão com isolamento `company_id` e permissões de owner/manager/waiter/cashier em cada endpoint. Nenhum recurso é criado por mera aparência de UI.

**Leitura obrigatória:** [../AGENTS.md](../AGENTS.md), [README.md](README.md), [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md), [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md), [TESTING.md](TESTING.md) e [SECURITY.md](SECURITY.md).


## Retomada • página de detalhes e painel de empresa (20/11/2026)

Branch `feat/superadmin-company-details-panel-20261120`, baseada na PR #138 (`feat/billing-recovery-plan-management-20261120`), sem alterar `main`. Ao clicar no nome na tabela Empresas, abre página própria `/superadmin/companies/:id` com CTA `Abrir painel`. O painel é administrativo, por empresa, com metadados, equipe existente via admin APIs, fuso editável e auditoria, **sem impersonação de usuário** e sem Food operacional. Endpoints novos `GET /api/admin/companies/:id/details` e `PATCH /api/admin/companies/:id/settings` com proteção RBAC/sessão/MFA e auditoria. Frontend `src/components/superadmin/company-details-page.tsx`; testes novos `tests/company-admin-panel.test.mjs` e E2E em `tests/e2e/superadmin.spec.ts`. Leia `docs/COMPANY_DETAILS_PANEL_2026-11-20.md` para limites e estado da validação. Não declarar E2E verde ou release até executar no SHA final.
