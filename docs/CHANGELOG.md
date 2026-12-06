## 06/12/2026 · Integração da homologação Food (branch fix/homologacao-integracao-20261206, sem merge na main)

- **As 6 frentes da homologação foram integradas numa branch só**, nesta ordem: CI/E2E (GitHub Actions, CircleCI removido), pizzas #199 + mesas #202, segurança #66/#67, deploy/observabilidade/backup, LGPD/docs/decisões, SSE/KDS/PDV de balcão. Nada mergeado na `main`, nenhuma PR aberta ainda.
- **Schema renumerado sem colisão:** pizzas **v24**, segurança **v25** (era v24 na branch), balcão/SSE **v26** (era v24 na branch). Migrações, testes de versão, restore drill e docs atualizados; banco novo e legado v23 sobem até v26 com `foreign_key_check` limpo.
- **Conflitos resolvidos:** `server/db-schema.mjs`, `server/app.mjs` (rate limit + readiness/metrics, monitoramento isento de 429), `server/config.mjs`, `docs/CHANGELOG.md`, `docs/DEPLOYMENT.md`, `docs/ARCHITECTURE.md`, `docs/FILE_MAP.md` e listas de versão dos testes.
- **Correções de integração:** `docs:check` sem referências ao CircleCI removido; fixture v23 do teste de balcão completada com `food_categories`/`food_products`; teste de rate-limit anônimo determinístico; E2E roda com `API_RATE_LIMIT_DISABLED=1` (config só aceita em `NODE_ENV=test`, produção recusa) porque o servidor/usuário compartilhado do Playwright estoura os limites de produção por desenho; seletores E2E de pizzas (parágrafo mobile), gerente (escolha explícita da comanda, comportamento do #202) e mesas (reabrir comanda após cancelar Fechar Mesa) atualizados.
- **Validação local no HEAD de código `95f764d3`:** unitários **415/415** (Food 92/92), produção **12/12**, recovery **4/4**, stress **7/7**, E2E Playwright **134/134**, compat **5/5** (Chromium/Firefox/WebKit/Pixel 7/iPhone 15), lint, build e `docs:check` limpos. `npm audit` não rodou: endpoint bloqueado pelo proxy deste ambiente. Sem CircleCI.
- **Ainda não homologado:** falta abrir PRs/merge revisado, deploy real com domínio/TLS, piloto em restaurante com impressora física e as decisões do Jonas (fiscal D1, pagamento D2, PDV comercial D3, DPO, segregação #66 A/B). Recovery codes de MFA antigos precisam ser reemitidos no deploy (mudança de chave da v25).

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
## 05/12/2026 · Segurança (homologação #66/#67, schema v25)

- **Recuperação de MFA em duas pessoas (#67):** removido o CLI de passo único `disable-mfa <email>`. Agora: (1) shell abre a solicitação (`disable-mfa <email> --requested-by <superadmin@email> [--reason ...]`, nada é desligado); (2) outro Superadmin aprova via `POST /api/admin/mfa-recovery/:id/approve` com senha + fator MFA, após espera mínima (`MFA_RECOVERY_MIN_WAIT_MS`, padrão 15 min) e dentro de 24 h; (3) shell executa (`disable-mfa --execute <request-id>`), limpando MFA, recovery codes e sessões. Lista em `GET /api/admin/mfa-recovery`, cancelamento em `POST .../:id/cancel`. Cada passo grava `auth_audit`. Sem UI de Superadmin. Autosserviço `POST /api/auth/mfa/disable` inalterado.
- **Segregação de identidade (#66, fase 1):** `deriveSubkey()` (HMAC-SHA256 com rótulos de propósito) — a chave de cifragem MFA nunca mais é reusada crua como chave HMAC em recovery codes e buckets de rate limit. Documento: `docs/IDENTITY_SEGREGATION_2026-12-05.md`. Separar o arquivo de identidade foi avaliado e documentado como inviável agora (SQLite não permite `REFERENCES` para banco anexado; 34 FKs para `users(id)`). **Recovery codes antigos invalidados — reemitir com `POST /api/auth/mfa/recovery/rotate` após o deploy.** HMACs de WhatsApp e de convites de plataforma continuam com a chave crua; migração em PR separada.
- **Rate limit de API:** janela fixa de 60 s por escopo antes do roteamento em `/api/*`: Food 300, admin/tenant 180, billing 60, auth 120 req/min autenticado (menores anônimos). 429 `TRY_LATER` + `Retry-After: 60`. Buckets de login/ações sensíveis inalterados.
- **Integridade de auditoria:** `auth_audit` com IP, user-agent, detalhes e hash chain SHA-256 (`verifyAuthAuditChain()`); CLI `audit-verify` / `audit-export`. Retenção de 90 dias reancora a primeira linha retida. `deleteCompany` não apaga mais `tenant_audit` (v25: `company_id` anulável, `ON DELETE SET NULL`, `company_id_retained`).
- **Schema v25 em arquivo próprio (`server/security-schema.mjs`)** — renumerado na integração da homologação (era v24 na branch, colidindo com pizzas v24; contador SSE ficou v26).
## 06/12/2026 · Deploy instalável, observabilidade e backup operacional (branch fix/homologacao-deploy-20261205, sem merge)

- **`deploy/install.sh`**: instalação Caddy + systemd + Node 24 como usuário dedicado `planora` (dados 0700, app 0750, env 0600, chaves MFA/backup independentes com recusa de sobrescrita sem `--force-env`), `npm ci` + build + `npm prune --omit=dev`, 5 unidades systemd, Caddyfile por domínio, `systemd-analyze verify` e verificação viva (health, readiness, metrics, backup, restore drill). `--staging` separado (nunca o banco de produção); `--prefix` para teste local rootless.
- **Observabilidade sem dependências**: logs JSON com redação de segredos, `GET /api/metrics` por rota (média/p50/p95/máximo, 4xx/5xx, teto de cardinalidade, loopback-only no Caddy) e `GET /api/health/ready` de verdade (banco, disco, WAL, frescor de backup consultivo).
- **Backup operacional**: timer diário 03:00 com retenção (`backup:prune`, 14 mais recentes, nunca abaixo de 30 dias) e `backup:drill` (restore segregado 0700 com `integrity_check` + `foreign_key_check`, relatório JSON). RPO 24 h, RTO alvo 1 h.
- **Validação:** instalação `--prefix` completa, 383/383 testes Node (371 + 12 novos), produção 12/12, lint e build limpos. Caddy não instalado no host de teste: `caddy validate` fica para o servidor. Sem domínio/TLS/host real, sem offsite, sem alertador.
## 06/12/2026 · LGPD mínima + correções de docs + decisões fiscal/pagamento (homologação Food)

- **LGPD mínima implementada (API + testes, sem stubs):** `GET /api/auth/privacy/export` (só dados do próprio titular, nunca hashes/segredos/tokens); `POST /api/auth/privacy/delete-account` com senha + fator MFA + confirmação exata de e-mail, exclusão por anonimização (`excluido-<aleatório>@anonimo.planora.local`, `active=0`, `password_hash='deleted'`), recusas fail-closed 409 `SOLE_PLATFORM_OWNER`/`LAST_COMPANY_OWNER` e auditoria `auth.account_deleted` preservada; `POST /api/tenants/:companyId/food/privacy/anonymize-customer` (owner/manager, nome exato) preservando valores, itens, datas, status, pagamentos e turnos, com auditoria só de contagens. Sem migração nova (evita colisão com a v24 de pizzas da PR #199). Código em `server/privacy.mjs` e `server/routes/privacy.mjs`; testes em `tests/privacy.test.mjs` (6 testes).
- **Docs novas:** [LGPD.md](LGPD.md) (inventário + bases legais, minimização, retenção — `auth_audit` 90d, billing/caixa nunca excluídos, gap `tenant_audit` destruído por `deleteCompany` — consentimento pt-BR, DPO a nomear, incidente ANPD 3 dias úteis, lista do que falta) e [DECISOES_FISCAL_PAGAMENTO.md](DECISOES_FISCAL_PAGAMENTO.md) (NFC-e F1/F2, gateway P1/P2, PDV de balcão D3, custos sem preços inventados, o que o Jonas precisa decidir/fornecer: certificado A1, CSC, IE, conta de gateway, quem recebe o dinheiro). Nenhum provedor escolhido, nenhuma conta criada.
- **Correções de docs:** `API.md` (afirmação obsoleta sobre pedidos/PDV/printing + seção LGPD); `DEPLOYMENT.md` (migrações "até v9" → v23; LGPD aponta para `LGPD.md`); `DATABASE.md` (enquadramento v4 → v4–v5 + v18–v23, versões 1→23, "antes de criar tabelas de pedidos" cumprido na v18, falsa "sem API de provisionamento" corrigida, wording de PDV); `FILE_MAP.md` (`TRIAGEM_E_PR.md` → `TRIAGEM_ISSUES_2026-12-05.md`, HEAD `3ef74f1` → `f87e16e8`, docs 73 → 76, paths qrcode, timers de deploy, ~30 arquivos antes sem mapa); `ARCHITECTURE.md`/`PRODUCT.md` (HEAD → `f87e16e8`); `docs/README.md` ("pedidos/PDV ainda não existem" corrigido + seções LGPD/fiscal e fluxo de empresa/branding/onboarding). Rótulo do plano Core "PDV e caixa" → "Caixa manual e turnos" (catálogos semeados mantêm o rótulo até nova versão de plano, v15 imutável).
- **Regra de dono de docs + checagem:** `npm run docs:check` (`scripts/check-file-map.mjs`, coberto por `tests/docs-file-map.test.mjs`) verifica que toda referência do FILE_MAP existe e que todo arquivo em `server/src/tests/scripts/deploy/docs/public/raiz` está mapeado.
- **Validação (branch `fix/homologacao-lgpd-docs-20261205`, 06/12/2026):** `npm test` **379/379** (371 base + 6 privacidade + 2 docs-file-map), `npm run lint` limpo, `npm run build` limpo, `npm run docs:check` OK (255 referências, 403 arquivos). Uma primeira rodada sob carga paralela de outras frentes marcou 377/378 com falha sem detalhe em `tests/food-table-clock.test.mjs`; o arquivo passa isolado (2/2) e a rodada seguinte foi 379/379 — flake de carga, sem relação com esta leva. Sem merge, sem CircleCI, sem E2E Playwright nesta leva.
- **Decisões pendentes do Jonas:** D1 fiscal (F1/F2), D2 pagamento (P1/P2), D3 PDV de balcão, DPO (nome/contato), contatos do plano de incidentes.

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

## 22/11/2026 · Food frontend reestruturado em shadcn/ui

- Adota Sidebar e SidebarInset originais do shadcn no painel do proprietário/gerência, com Sheet de navegação mobile.
- Dashboard mostra pedidos recentes e mesas em uso reais, com KPIs concisos e sem textos de preenchimento.
- Cardápio vira tabela filtrável; criação de categorias/produtos/mesas, pedidos/entrega, bairros, estoque e fichas técnicas ficam em painéis laterais.
- Simplifica topbar e usa tokens neutros por escopo; mantém todas as APIs e permissões.
- Testes de contrato e Playwright ajustados para novos fluxos. Build e E2E pendentes antes da homologação.

## 22/11/2026 · Planora Food repaginado em shadcn/ui

- Workspace e todos os papéis de restaurante receberam uma interface white/light consistente, sidebar em desktop e navegação mobile limpa.
- Dashboard do proprietário com KPIs reais, ações rápidas, mesas modernizadas e Skeleton; demais áreas Food usam cards, ações e diálogos shadcn padronizados.
- Garçom e entregador recebem cards de operação e ações touch-friendly; caixa recebe cartões financeiros e segmentos novos.
- Remove grande parte dos overrides visuais antigos, preserva impressão, filas offline, confirmação e isolamento. Backend intocado.
- Testes de contrato visual e Playwright adicionados; suíte completa, lint e build pendentes.

## 22/11/2026 · Superadmin: "Abrir painel" com operação Food real (em PR)

- Remove o bloco simulado que dizia que PDV/comandas não estavam disponíveis e exibe dados Food de verdade nas abas Resumo, Mesas, Pedidos, Cardápio, Estoque, Impressão e Caixa.
- Consulta autenticada, auditada e isolada por empresa, sem impersonar o proprietário ou conceder permissões de escrita.
- Mantém a gestão administrativa existente e o design responsivo mobile; trata o ambiente ainda não provisionado sem inventar dados.
- Testes de contrato HTTP e navegação mobile adicionados, ainda não executados neste ambiente; sem merge na main.

## 22/11/2026 · Visual mobile do Planora Food

- Gerência e garçom usam navegação inferior flutuante. A folha Mais agrupa as seções secundárias da gerência e a aba Pendentes mostra a fila do garçom.
- Caixa, entregador e relatórios usam controles segmentados. Listas, formulários e confirmações compartilham tipografia de sistema, áreas seguras e alvos de toque maiores.
- As mudanças visuais do Food são ativadas até 767 px. O garçom mantém o mesmo visual ao reabrir o app offline.

## 22/11/2026 · Operação do Planora Food no PR #176

- Mesas e comandas ganham histórico paginado, observações por item e transferência entre mesas abertas ou para uma mesa livre.
- Caixa divide a conta igualmente entre pessoas ou distribui unidades por item. O servidor preserva os centavos e valida os recebimentos por parte.
- Cozinha e bar recebem vias próprias com observações. A fila permite filtrar por setor e localizar impressões que exigem conferência.
- Garçons podem corrigir um pedido rejeitado durante a sincronização e reenviar só aquele pedido, preservando as demais pendências.
- Estoque registra produção em lote, rendimento, contagem física e consumo líquido dos últimos sete dias.
- Delivery registra taxa e previsão por bairro. O entregador informa a falha, e a gerência confirma a devolução física.

## 22/11/2026 · Correções da revisão do Planora Food

- Carrinhos separados por comanda e confirmação vinculada à comanda revisada. A fila offline preserva conflitos locais, sincroniza comandas independentes e permite descarte explícito.
- Impressão exige autorização única por tentativa. A migração v21 encaminha reservas antigas para conferência manual. Caixas, recebimentos e movimentações existentes bloqueiam a exclusão definitiva da empresa.
- Pedidos em andamento aparecem antes do histórico, com paginação. A gerência pode substituir um entregador que perdeu acesso após o despacho.

## 21/11/2026 · Planora Food terceira implementação em PR #176

- Migração v20: ingredientes, fichas técnicas por produto, saldos, snapshots de consumo em cada pedido e movimentações imutáveis.
- Um pedido é aceito somente se todos os ingredientes configurados estiverem disponíveis; baixa agregada e criação de impressão na mesma transação. Pedidos sem ficha seguem possíveis e são identificados como não monitorados.
- Cancelamento antes do início do preparo devolve exatamente os ingredientes do snapshot original; se já estava Preparando, não há devolução automática de ingredientes potencialmente usados, com auditoria e revisão física.
- Garçom mobile identifica ingredientes esgotados, com validação efetiva no servidor quando um comando offline for sincronizado.
- Proprietário e gerente ganham painéis clean de Estoque e Relatórios (7/30 dias), sem métricas financeiras inventadas.
- Testes de integração e HTTP foram escritos, mas NÃO executados por indisponibilidade da CI. Sem merge e sem homologação.
- Guia: FOOD_PHASE3_2026-11-21.md.

## 21/11/2026 · Planora Food, segunda implementação em PR #176

- Schema v19, turnos de caixa, registros manuais de dinheiro/Pix/cartão, pagamentos parciais, movimentos de dinheiro e conciliação física.
- Caixa acessível por cargo próprio; proprietário/gerente também administram. Registros auditáveis, correção administrativa sem estorno real.
- Fechamento de mesa bloqueado se houver saldo a receber; pagamentos existentes bloqueiam aumento/cancelamento inesperado do valor da comanda.
- Impressão incerta pode ser reconhecida fisicamente sem reimpressão; tentativas e revisões continuam auditadas.
- Novo GET /fiscal/status bloqueia explicitamente emissão fiscal não configurada. Nenhuma NFC-e gerada.
- Testes escritos, ainda não executados por restrições de ambiente. PR draft, sem merge na main.
- Guia completo: FOOD_PHASE2_2026-11-21.md.

## 21/11/2026 · Fundação Food em PR, não mesclada na main

- Banco SQLite v18: papel entregador, produtos, mesas, comandas, pedidos, itens com preço capturado no servidor, entregas, auditoria e fila de impressão.
- RBAC tenant com três painéis independentes: proprietário/gerência, garçom mobile e entregador mobile; isolamento por empresa e por atribuição de entrega.
- Garçom: mesas verdes livres/vermelhas ocupadas, nome do cliente, cronômetro, revisão e confirmação explícita de itens; fila IndexedDB offline sem reenvio duplicado.
- Comandas internas: impressão por driver do sistema, perfis 58/80 mm, logs, falhas, status incerto e reimpressão com revisão; não há KDS.
- NFC-e e emissão fiscal **não implementadas**. Não declarar essa impressão como documento fiscal.
- Testes de regressão foram escritos. Build, E2E, impressora física e CircleCI **não foram validados nesta branch**.
- Contrato e limites: `docs/FOOD_ARCHITECTURE_2026-11-21.md`.

## 21/11/2026 · Remediações da auditoria da main

- Dashboard passa a apresentar eventos de exclusão de empresas no histórico, sem ressuscitar dados pessoais excluídos; a consulta mantém somente eventos de entidade empresa.
- A CSP do Caddy permite exclusivamente `https://images.unsplash.com` para a imagem editorial usada no modal de criação, sem permitir origens remotas para scripts.
- Planos com licença passam a aplicar a franquia de membros em convites e novamente no aceite transacional. Resposta HTTP `409 LICENSE_USER_LIMIT`, sem cadastrar usuários órfãos.
- A fila de recuperação filtra no SQLite licenças com vencimento em até três dias, sem trazer todas as licenças futuras para a memória.
- Timeout de cliente usa mensagem contextual neutra, sem dizer incorretamente que uma empresa foi criada.
- Testes de regressão foram adicionados. **Não há confirmação de execução de `npm test`, build, navegador ou CircleCI neste SHA até validar no ambiente apropriado.** O projeto não está liberado para produção por essas alterações.

## 21/11/2026 · Menu de ações de empresas

- Lista mobile e tabela desktop usam os mesmos atalhos de edição, estrutura e menu de três pontos.
- O menu da lista e dos detalhes permite ativar ou desativar o cadastro. O proprietário da plataforma também pode suspender uma licença vigente ou confirmar a exclusão de uma empresa desativada digitando seu nome exato.
- A suspensão registra um evento auditável e preserva o plano, o prazo e os dados da empresa.

## 21/11/2026 · Refinamento visual do Planora mobile

- Barra inferior translúcida com cápsula na aba ativa, menu Mais em folha inferior e áreas seguras no cabeçalho e nas folhas.
- Títulos de página, controles segmentados, login, listas, notificações, convites e área da empresa com a mesma linguagem visual até 767 px.

## 21/11/2026 · Organização do código

- Separação das rotas HTTP por domínio e das migrações SQLite da abertura da conexão.
- Clientes de API agrupados por domínio com os mesmos exports públicos.
- Diretório de empresas, diálogo de processamento e estilos mobile organizados em módulos menores.

## 21/11/2026 · Correções após a revisão da main

- Restaurada a compilação do cadastro em quatro etapas e do editor de perfil.
- O editor carrega o perfil atual antes de liberar a edição. A ação do aviso de conflito no cadastro abre e atualiza o diretório de empresas.
- Os ícones de atualizar e de notificações voltam a usar o mesmo formato circular no cabeçalho mobile.
- Suítes de migração e backup verificam o schema v17 e a restauração do perfil. Playwright permite executar o projeto Chromium pelo nome e verifica os fluxos de edição e exclusão no navegador.

## 21/11/2026 · Página Detalhes da empresa responsiva no mobile

- Cabeçalho compacto nos celulares: botão voltar de toque fácil, atualizar com ícone acessível, banner menor e logo proporcional com lápis de edição rápida preservados.
- Nome longo com quebra de linha, descrição real exibida quando informada e textos genéricos ocultos no mobile. Ações Editar cadastro/Abrir painel ocupam largura adequada em telas de 320 a 430 px.
- KPIs adaptáveis (uma coluna em 320 px, duas a partir de 360 px), cards de cadastro/licença configurados para textos longos e menores espaçamentos, sem alterar as colunas desktop.
- Detalhes e painel organizam conteúdo sem scroll horizontal, inputs e controles de toque com alturas acessíveis, histórico paginado responsivo, diálogos de status/exclusão adequados a telas pequenas.
- Espaço no fim da página evita sobreposição com a barra inferior do celular. Backend, permissões, exclusão protegida e uploads permanecem inalterados.
- Novo teste estático e Playwright em 320/375/390/430 px. Build e testes visuais reais devem ser validados no CI antes da homologação.

## 21/11/2026 · Ações de empresa nos três pontos e edição rápida de imagens

- Na página de detalhes, o botão independente de ativar/desativar cadastro virou menu de três pontos com opções para **Ativar/Desativar** e **Excluir empresa** (a última apenas para o proprietário da plataforma).
- Exclusão permanente exige cadastro inativo, nome exato digitado, permissão de owner e confirmação explícita. Dados financeiros com faturas ou contratos externos impedem a exclusão; registros dos outros tenants ficam intocados. O UUID, autor e tipo de ação ficam preservados em auditoria administrativa.
- O banner e a logo têm ícones de lápis diretamente sobre a imagem. É possível selecionar e salvar outra foto imediatamente, com a mesma validação de PNG/JPEG/WebP e otimização do editor existente.
- Removido o selo redundante “Cadastro ativo/inativo” do cabeçalho, mantendo a situação da empresa no indicador próprio abaixo.
- Testes de API com banco temporário cobrem nome incorreto, empresa ativa, autorização, isolamento, histórico e cobrança. Verificação estática de UI adicionada; testes reais de navegador ainda não executados.

## 21/11/2026 · Editor de perfil com menos textos

- Removidos subtítulo visível redundante, etiqueta duplicada de prévia, descrição fictícia, explicação dos formatos de imagem e nota desnecessária sob os campos.
- A descrição no cartão de prévia aparece somente quando preenchida. Mantidos rótulos de campos, ações e mensagens de erro essenciais.
- O modal preserva acessibilidade por descrição oculta para leitores de tela. Layout aprovado, uploads, persistência e API não foram modificados.
- Adicionados testes de regressão estático e E2E; execução automatizada completa pendente de CI.

## 21/11/2026 · Ajustes de proporção no editor visual da empresa

- Corrigida a altura rígida do modal `Editar perfil da empresa` que criava grande vazio sob a prévia e rolamento interno desnecessário em telas de notebook.
- Layout compacto e proporcional (até 990px), com colunas equilibradas, campos com espaçamento consistente, título de seção mais legível e prévia visual valorizada.
- Controles de banner/logo agrupados, removida caixa de orientação pesada e rolagem agora limitada a telas menores ou conteúdo extra. O botão Salvar permanece fixo no rodapé do modal.
- Adicionados testes de layout estático, verificação de scroll no desktop 1366×768 e acessibilidade visual mobile 390px. Persistência, uploads, permissões e backend permanecem inalterados.

## 21/11/2026 · Perfil visual completo por empresa (Superadmin)

- Removidos o breadcrumb "Nova organização" e o indicador textual "Etapa 1 de 4" do modal de criação. Progresso acessível de quatro etapas permanece.
- Cards mobile e área livre inteira das linhas desktop abrem detalhes, preservando o funcionamento isolado dos botões de ação.
- Editor de cadastro ampliado com pré-visualização estilo perfil, logo circular, banner, uploads e remoção, nome, telefone, descrição e site HTTPS.
- Detalhes agora exibem a identidade visual persistida; banco recebe migração v17 separada e API de alteração com validação de raster, autenticação e auditoria sem dados de imagem.
- Testes de integração, UI e fluxo E2E adicionados ou atualizados. Resultados automatizados e visual em navegador precisam de execução em ambiente com checkout.

## 21/11/2026 · Ajuste de acentos verdes suaves no modal Criar empresa

- Mantido o wizard clean de quatro etapas, sem alterações de formulário, backend ou responsividade.
- Botões principais passam de cinza-escuro para verde pastel #a7df91 com texto verde profundo para contraste; hover suavizado.
- Progresso, etapa ativa e seleção Planora Food recebem realces verdes leves. Fundos principais, campos, demais segmentos e resumos permanecem neutros, evitando excesso de verde.
- Verificações estáticas do componente e teste de regressão de paleta atualizados. Build e testes E2E devem ser executados no CI.

## 21/11/2026 · Redesign clean do modal Criar empresa em quatro etapas

- Fluxo atual: Produto → Empresa → Plano → Revisão, sem etapa Responsável ou convite dentro do modal; APIs opcionais de convite e gestão de equipe não mudaram.
- Telefone opcional com prefixo +55, máscara de DDD, 10/11 dígitos nacionais, suporte a colagem e envio com DDI.
- Cards neutros, pouco verde, plano simplificado, revisão em linhas, rodapé responsivo e três textos auxiliares redundantes removidos.
- Testes estáticos e Playwright atualizados; execução de build/CI deve ser confirmada no checkout.

## 21/11/2026 · Modal Criar empresa mais limpo e foto Food melhor (PR em revisão)

- Substituída a colagem externa de ilustrações por foto real de restaurante (Unsplash), recortada com `object-cover` e fallback local em gradiente.
- Escolha do tipo de empresa reduzida a um cartão Planora Food; futuros produtos foram reunidos em `Outros segmentos` recolhido por padrão, sem seleção ou botões de prévia.
- Preservados os cinco passos, ações, validações, permissões, planos, segurança, retries e provisionamento técnico atual. Sem módulos Food operacionais.
- Atualizados testes estáticos e Playwright; execução CI real ainda não confirmada.

## 21/11/2026 · Cards de indicadores de Empresas iguais aos de Financeiro no desktop

- Alinhada a apresentação dos quatro KPIs de Empresas ao padrão do Financeiro apenas em >=768px: número à esquerda, ícone verde à direita, raio `rounded-xl`, borda discreta, sem sombra, valor 24px e rótulo 11px.
- Layout, ícones, espaçamento e tipografia dos cards iPhone (<768px) preservados; nenhum código de Financeiro nem backend foi alterado.
- Testes estáticos e Playwright em 390/1024/1440px adicionados. Execução de browser/build/CircleCI ainda sem confirmação.

## 21/11/2026 · Recriação da página Empresas baseada no mockup (PR em revisão)

- Transformado o layout de Empresas em visão com quatro indicadores globais de dados reais (total, ativas, inativas e estruturas preparadas), sem números ou percentuais inventados.
- Refeito o cabeçalho, diretório, toolbar e tabela desktop com badge de status, ambiente técnico e ações compactas acessíveis.
- Mobile com cartões iPhone distintos, contato/datas/estrutura reais, ações em grade responsiva e indicador de página ativo; nenhum overflow pretendido em 320px.
- Resumo reutiliza `overview.summary` autenticado já carregado; Atualizar reutiliza callback do dashboard, sem refetch redundante.
- Testes estáticos ampliados e Playwright contra API real em 7 larguras, ainda não executados em browser/CI neste ambiente. Nenhuma alteração server/lock.

## 21/11/2026 · Refino de Empresas desktop e mobile (PR em revisão)

- Cabeçalho e CTA Criar empresa mais consistentes; toolbar única para busca, status, CSV e atualizar; total real contextualizado.
- Tabela desktop com cabeçalho e linhas refinados, botões de ação compactos, estados vazio/carregamento preservados e paginação equilibrada.
- Cartões iPhone com cabeçalho inteiro acessível ao toque, status e metadados legíveis até 320px e ações em duas colunas, sem rolagem lateral prevista.
- Mantidos filtros, exportação, leitura e edições existentes; criadas regressões de layout e fluxos em cinco larguras. CI/Playwright real não verificado.

## 21/11/2026 · Fonte SF Pro de sistema em todo o mobile (PR em revisão)

- Padronizada a família tipográfica até 767px com `-apple-system` (San Francisco nativa do iPhone), incluindo páginas, login, convites, formulários, notificações e portais Radix; fallback moderno `system-ui` para Android/outros dispositivos.
- Preservado SF Mono/monospace em códigos e identificadores técnicos. Nenhum arquivo proprietário de fonte ou dependência adicionado.
- Novas regressões estáticas, Playwright e WebKit iPhone; fonte do desktop permanece inalterada em 768px+. Execução de build e CI ainda pendente de confirmação.

## 21/11/2026 · Padronização nativa Apple-like em todo o mobile (PR #157)

- Atualizados os cinco itens da tab bar para estado ativo no ícone e cápsula translúcida, preservando todos os destinos existentes.
- Criado vocabulário único no celular de listas agrupadas, fundos/superfícies, títulos, badges, campos e controles iOS nas oito telas do Superadmin.
- Adaptados os dialogs, inclusive o wizard, para bottom sheets com safe areas no iPhone; preservados formulários e permissões.
- Refinados o inbox de notificações, menu Mais, detalhes de empresa, tenant, convites e equipe. Nenhum módulo operacional Food foi criado.
- Estendidos os testes Playwright/compatibilidade WebKit iPhone e regressões estáticas. Sem validação de CI/build em tempo de execução neste ambiente. Desktop >=768px não recebe novos estilos.

## 21/11/2026 · Correção de responsividade iPhone e sino Liquid Glass (PR #157)

- Corrigido sino sem fundo no header mobile: `SheetTrigger` do Radix substitui o `data-slot` do `Button`; regra Liquid Glass agora usa também o marcador explícito da notificação, com 44px e badge legível.
- Revisados cabeçalho/títulos, avatar em 640–767px, KPIs em 320px, paginação de Empresas e Financeiro, campos e textos longos e cabeçalho do usuário de empresa. CSS limitado a <=767px; sem mudanças no backend e no visual PC.
- Acrescentados testes E2E de 7 rotas em 5 larguras mobile, sino versus atualizar, ausência de overflow e layout da conta tenant; reforçadas as regressões estáticas. Execução npm, Playwright e CircleCI aguardando ambiente com checkout.

## 21/11/2026 · Aparência iPhone exclusivamente no mobile (PR em revisão)

- Auditoria corretiva do mobile: barra inferior invisível agora realmente não interativa durante digitação; botão de fechar explícito no menu Mais; fechamento das notificações com alvo de 44px; cobertura real de ações nos cartões de empresa com dados sintéticos. Testes ainda aguardam execução no CI.
- Homologação: adicionada em `test:compat` a matriz WebKit iPhone 15, com verificação da barra Liquid Glass, toque e layout mobile; capturas Playwright de 8 telas anexadas aos artefatos da CircleCI quando executada. Execução e status remoto seguem não comprovados neste ambiente.
- Revisão de fidelidade às HIG do iOS 27: Liquid Glass concentrado nas barras, menus/modais em portais Radix adaptados, seções agrupadas de Segurança e menu Mais, switches e controles segmentados com dimensões iPhone. Desktop mantém navegação original.
- Empresas: nova listagem por cartões iOS no celular com todos os controles originais; tabela do PC inalterada. Barra inferior respeita teclado e preferências de alto contraste/transparência reduzida, com alvos de toque maiores.
- Superadmin, login e acesso às empresas com apresentação mobile inspirada nas Human Interface Guidelines: grupos, tipografia, vidro sutil, safe areas, controles de toque e barra de navegação inferior com rotas existentes.
- Refatoração do cabeçalho **sem duplicar** notificações. Design e zoom do PC mantidos por breakpoint <768px; nenhuma alteração de API, banco ou autenticação.
- Testes estáticos e E2E mobile/desktop adicionados; npm/build/Playwright/CircleCI **não executados no SHA exato**, aguardam homologação.
- Detalhes: [IOS_MOBILE_VISUAL_2026-11-21.md](IOS_MOBILE_VISUAL_2026-11-21.md).

---

## 21/11/2026 · Revisão do cadastro, notificações e manutenção

- O cadastro de empresas avança do plano para a revisão e envia os dados somente na confirmação final.
- Respostas atrasadas do contador de notificações não desfazem uma leitura confirmada.
- A paginação explícita do Financeiro aceita os parâmetros padrão usados pela tela.
- Cancelamento repetido com outra chave preserva a data e o histórico originais.
- A limpeza dos dados antigos roda a cada 15 minutos, inclusive sem tráfego de login.
- A verificação de backup externo exige que o Rclone confirme o arquivo esperado mesmo quando o comando termina com sucesso.

## 21/11/2026 · Consistência da exportação de empresas

- O CSV mantém a visão de dados do início da consulta durante edições simultâneas. Datas de cadastro inválidas deixam a célula de data vazia, preservando as demais linhas.
- Uma falha inesperada após o início da resposta interrompe a conexão do download.

## 21/11/2026 · Consistência das licenças no Superadmin

- Repetir o cadastro de uma empresa consulta o estado efetivo da avaliação antes de exibi-la no resultado.
- Uma solicitação de avaliação recebe 409 se já houver licença vigente. A licença e o histórico existentes são preservados.
- A prorrogação retorna 400 para identificadores com tipos inválidos.

## 21/11/2026 · Notificação da avaliação inicial

- Ao criar empresa com plano, o evento de início da avaliação agora gera notificação financeira aos proprietários elegíveis na mesma transação. Replay não duplica o aviso; falha ao registrar reverte a criação.

## 21/11/2026 · Avisos de suspensão após carência

- Corrigida a deduplicação da fila local: uma nova suspensão após carência agora usa o prazo efetivo e gera aviso próprio. Avisos legados já emitidos após o prazo estendido permanecem deduplicados.
- Testes reproduzem a falha e a compatibilidade com registros antigos. Fila local não significa envio ao cliente.

## 21/11/2026 · Otimização do Superadmin

- Distribuição de notificações passa a buscar administradores e preferências em uma consulta e reutilizar a instrução de inserção, mantendo destinatários, preferências, deduplicação e transações.
- Reutilizados os formatadores UTC do resumo administrativo; rótulos e resposta permanecem iguais.
- Comparação sintética local: mediana de 14 eventos para 500 destinatários de 23,43 ms para 6,96 ms; 1.000 resumos em banco sintético de 481,08 ms para 186,04 ms. Resultados não representam garantia de produção.
- Testes: Node 233/233, produção 9/9, recovery 4/4, stress 7/7, E2E API 22/22, build/lint aprovados. E2E visual bloqueado por restrição de Chromium neste ambiente; CircleCI remoto não verificado.

## 21/11/2026 · Continuação da auditoria de migração e compilação

- Corrigidas mais três expectativas de versão desatualizadas nos testes de migração financeira, persistência e segurança.
- Removida condição redundante no painel móvel de convites que impedia a compilação TypeScript; a regra externa e o comportamento permanecem.
- Suíte Node 232/232, produção 9/9, recovery 4/4, stress 7/7, 22 testes E2E de API, build e lint passaram. Auditoria npm de produção não apontou vulnerabilidades. Navegador visual bloqueado pelo ambiente; CircleCI remoto não verificado.

## 21/11/2026 · Correção dos testes de migração v16

- Atualizados os testes de migração de banco legado e restauração criptografada para incluir a migração 16 da central de notificações.
- O teste de recuperação também verifica a preservação de notificações e preferências após backup/restauração. As duas suítes específicas passaram: 8/8 testes. Suíte completa e CircleCI ainda não verificados nesta revisão.

## 20/11/2026 · Auditoria e correções de segurança, dados e UX no wizard (PR #147 em revisão)

- Corrigido import `Check` ausente que poderia impedir o build; removida uma expectativa E2E de SVG que não existe mais.
- Adicionado fallback acessível das ilustrações remotas, com testes simulando CDN fora do ar; imagens reais continuam externas DrawKit.
- Corrigida validação de telefone: criação/edição agora recusam strings sem número real, e frontend usa a mesma regra de 8–15 dígitos. Nome normalizado e foco aplicado ao campo inválido.
- Diálogo de processamento não mostra botão X e bloqueia Escape/clique externo enquanto a API trabalha; a confirmação somente aparece após sucesso.
- Mensagens específicas para plano inválido, dados da empresa e convite; retorno à etapa correta. Conflito de chave idempotente não permite retry cego; revisão segura do cadastro.
- Criar empresa tem timeout de 45s no cliente; o diálogo não pode ficar bloqueado indefinidamente e o retry preserva a mesma chave, admitindo resposta perdida após commit.
- Replay idempotente recupera os detalhes da avaliação de 14 dias sem duplicar plano nem revelar novamente o convite. Plano anterior não fica selecionado automaticamente após concluir.
- E2E com imagens externas simuladas para reduzir flutuação do CI, testes novos de falha de CDN, validação, replay e estados de erro. **Runtime, Playwright visual e CircleCI ainda pendentes.**

---

## 20/11/2026 · Criação de empresa em cinco etapas com ilustrações externas DrawKit (PR em revisão)

- O Dialog de criação (agora até **1180 × 840px**) foi dividido em uma coluna ilustrada à esquerda e wizard de cinco etapas à direita, com progresso, Voltar/Continuar, validação e resumo final.
- Substituídos os quatro SVGs originais caseiros por **imagens externas do CDN DrawKit**. A arte de **Food** vem do pacote específico *Food & Restaurant Illustrations*, para refletir restaurante, alimentação e atendimento. Direitos de uso comercial e limitações documentados em `docs/COMPANY_CREATION_WORKFLOW.md`. As outras imagens são prévias de coleções; produtos futuros continuam **desabilitados**. Os quatro URLs foram verificados HTTP 200 AVIF, mas são uma dependência de rede externa.
- Em mobile, a ilustração grande dá lugar à miniatura e o rodapé fica responsivo, sem cortar ações.
- Não foram alterados o backend, a segurança de convites, os planos, a transação de provisionamento nem os modais reais de Criando/Concluído.
- Atualizados os testes E2E de cadastro Superadmin e criado `tests/company-wizard-layout.test.mjs`, com verificações de imagens, etapas e acessibilidade. **Build, Playwright e CircleCI aguardam execução/validação**.

---

## 20/11/2026 · Novo modal amplo de criação de empresa (PR em revisão)

- Substituído modal de 475px por formulário amplo (1120px, até 840px/94dvh), responsivo e majoritariamente shadcn/Radix: RadioGroup de produto, Field/Input, Select de catálogo, cards e resumo.
- **Planora Food** selecionável apenas neste modal; Serviços/Comércio/Imóveis aparecem Em breve desabilitados.
- Criação para platform owner atribui Core/Pro/Prime reais em **avaliação 14 dias sem cobrança**, transacional com empresa, setup e convite (idempotência obrigatória); admin cria sem ativação de plano.
- Envio fecha formulário e abre modal de processamento, exibe sucesso somente após API, check animado e tratamento de falha/retry.
- Testes HTTP/Node, E2E e snapshots estáticos adaptados; documentação canônica: [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).
- **Pendente:** execução de build, lint, testes Node/Playwright/CI exato no GitHub. Não mesclar sem o gate estabelecido em AGENTS.

---

## 20/11/2026 · Central de notificações Superadmin com eventos reais (PR em revisão)

- Migração **SQLite v16**: caixa de entrada persistida por destinatário e evento, deduplicação, estados de leitura/arquivamento e preferências individuais, sem alertas fabricados.
- Backend `server/notifications.mjs` e APIs `/api/admin/notifications`: paginação, filtros, contador de não lidas, ações individuais/em lote, preferências e rigor de sessão, permissões e Origin. Eventos de empresas, equipe, segurança, planos, licenças e avisos de recuperação entram na mesma transação de auditoria/negócio.
- Sino do `AppHeader` agora abre painel lateral shadcn com abas Todas/Não lidas/Arquivadas/Ajustes, badge, estados vazios, navegação contextual e responsividade, atualização por polling de 30 segundos, sem push ou WebSockets.
- Criado `Switch` shadcn Radix; sem SDKs novos ou dependência de serviço de notificações externo.
- Testes Node (migração nova/legada, isolamento/CSRF, role, preferências, idempotência e retenção) e Playwright mobile/Desktop adicionados, e guia [NOTIFICATIONS.md](NOTIFICATIONS.md).
- **Verificação estática e sintática de arquivos JS; npm/build/Playwright/CircleCI e QA visual ainda não validados no ambiente indisponível. PR permanecerá draft até concluir os gates.**

---

## 20/11/2026 · Correção exclusiva do mobile da Equipe administrativa (PR em revisão)

- O proprietário esclareceu que os últimos pedidos de refinamento eram **para o celular, não para mudar a organização do PC**.
- O desktop foi restaurado à disposição da `main` no merge `016cf37` (antes do rearranjo desktop da PR #143): cabeçalho com ações no canto direito, faixa de três KPIs em largura total, painel de membros com tabela `xl` e painel de convites abaixo, também com tabela `xl`.
- Apenas regras abaixo de `sm` foram ajustadas: os botões principais ocupam largura total, o botão de atualizar fica compacto à direita; KPIs recebem melhor densidade e as listas de pessoas/convites usam paddings menores, sem tabela horizontal; o estado vazio dos convites fica menor e os diálogos usam padding mobile adaptado.
- Backend, permissões, autenticação, MFA e APIs não foram alterados. E2E de seletor de tabela foram restaurados e criados testes de layout em 320/375/390px e regressão desktop. **Build, lint, Playwright, CircleCI e QA visual ainda não executados/conferidos** neste ambiente (Vercel Sandbox esgotado, acesso git remoto indisponível).

---

## 20/11/2026 · Composição horizontal da Equipe administrativa (PR em revisão)

- Pedido visual expresso: **estatísticas à esquerda e ações à direita na mesma faixa**, seguido de **Pessoas e cargos** e **Convites administrativos** lado a lado no desktop, sem blocos longos empilhados.
- `platform-team-page.tsx` organiza o cabeçalho e dois grids responsivos `data-team-overview-row` e `data-team-sections`. A tabela larga foi substituída por linhas/cartões de membro compactos com ações funcionais em qualquer tamanho, para a coluna esquerda caber sem rolagem horizontal.
- `platform-invitations-panel.tsx` mantém a lista compacta de convites, sem tabela larga na coluna direita. Pesquisa, filtro, refresh, criação, cópia de link, reemissão e revogação permanecem.
- E2E de equipe adaptados aos `data-team-member`/`data-invitation-recipient` e ganhou coordenadas de layout para conferir as duas faixas em 1280px. Testes estáticos de layout atualizados.
- **Sem alterações** nas APIs, permissões, regras de negócio, MFA, autenticação e persistência. QA de build, lint, Playwright visual e CircleCI **ainda não executado ou confirmado**; Vercel Sandbox anterior bloqueado pela cota Hobby.

---

## 20/11/2026 · Equipe administrativa responsiva (PR em revisão)

- Redesign mobile-first da página Equipe administrativa a partir de screenshot desktop recebido do proprietário. Cabeçalho com prioridade clara de ações, botões que cabem em 320–390 px, pesquisa acessível e três indicadores compactos.
- Pessoas e cargos exibem **cartões verticais antes de 1280 px** em vez de tabela horizontal, mantendo e-mail completo, data, cargo, MFA, status e ações reais. A tabela shadcn permanece em telas grandes.
- Convites administrativos ganham cartões mobile, estado vazio curto e contextual, busca/filtro só quando úteis, uma única ação visível de criar convite no cabeçalho da página e botão de refresh próprio só com ícone e nome acessível `Atualizar convites`.
- Acesso, autenticação, chamadas de API, MFA, convites e revogação permanecem inalterados no servidor. Layout do modal existente preservado.
- Testes: novo caso E2E `375px → 1280px`, atualização do seletor E2E de refresh de convites e teste estático de responsividade. Checagem de código em andamento. **Vercel Sandbox bloqueado por quota (402 até 01/12/2026); não afirmar npm/test/build/Playwright/CircleCI executados**.

---

## 2026-11-20 · Equipe administrativa, componentes shadcn e modais (PR em revisão)

- Removidos inteiramente os cards informativos `Permissões da plataforma` e `Últimas alterações` da página Equipe administrativa. Lista de membros, indicadores e convites reais permanecem.
- Modal de vínculo, alteração de cargo e revogação reorganizado com primitives shadcn/Radix: `Dialog`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `Separator`, `Avatar`; confirmação por senha/MFA mantida, erros sensíveis restritos ao modal, reset ao cancelar e layout responsivo com scroll.
- Modal de convites e revogação de convite alinhado a esse padrão, sem alterações de API ou persistência; telefone internacional segue o padrão validado.
- Adicionados `tests/platform-team-ui.test.mjs` e um E2E de UI em `tests/e2e/platform-team.spec.ts`. Inspeção estática dos fluxos e nomes existentes realizada. **Testes executáveis, build, lint, E2E visual e CircleCI ainda não confirmados**.

---

## 2026-11-20 · Polimento visual de Integrações, Segurança, Equipe e Financeiro (PR em revisão)

- Quatro páginas do Superadmin alinhadas visualmente às referências Visão geral, Relatórios e Empresas: shadcn, branco, títulos compactos, tipografia consistente e verde apenas em acentos.
- Integrações com recursos disponíveis em painel único e planejamentos em lista; Segurança com resumo compacto; Equipe com KPIs em uma faixa única; Financeiro com KPI e tabelas no padrão de Relatórios.
- Sem alterações de API, auth, SQLite, permissões, fluxos de negócio ou parâmetros. Textos de testes E2E existentes preservados.
- Ver `docs/SUPERADMIN_UI_POLISH_2026-11-20.md`. **Build, lint, E2E, CI e screenshot QA da branch ainda não executados**; manter PR rascunho até validação.

---

## 20/11/2026: detalhes e painel de empresa (draft)

- Novo fluxo por empresa em `Empresas`: clique no nome → detalhes completos → `Abrir painel`, com URL direta, voltar/avançar e dados reais.
- Painel administrativo de equipe, configurações de fuso, workspace e histórico; mantém os botões e o diálogo de estrutura anteriores.
- Endpoints Superadmin por UUID com RBAC, proteção de sessão/Origin/MFA e auditoria; não concedem acesso às rotas privadas do proprietário.
- Testes HTTP adversariais e E2E adicionados. **Execução integral do commit atual ainda pendente**; CI do PR anterior também tem uma falha E2E do refresh Financeiro. Manter como draft/NO-GO.

---

## 2026-11-20 • Financeiro unificado (PR #138 em revisão)

- Navegação e cabeçalho padronizados como **Financeiro**. Rota canônica `/superadmin/financeiro`, mantendo compatibilidade com `/superadmin/billing`.
- Catálogo simplificado em linhas, editor de planos no diálogo existente, licenças e recuperação no mesmo painel. Novo contador de recuperações é calculado no servidor sobre todas as empresas, não apenas a página atual.
- Regras de cobrança, permissões, auditoria e histórico de contratos permanecem no backend. Sem integração de pagamentos ou mensagens enviadas. Mudanças na branch da PR #138, ainda **não mescladas** à `main`; build, lint, E2E e CI do HEAD atualizado pendentes de verificação.

---

## 2026-11-20 • Recuperação mínima + editor de planos versionados (branch em revisão)

- v14: fila persistente e deduplicada de avisos de vencimento/suspensão (sem integração de envio), prorrogação excepcional de 7 dias, idempotência, auditoria e revalidação owner/sessão/MFA na transação. Expiração respeita `grace_until` sem apagar dados de restaurantes.
- v15: catálogo editável com histórico imutável, migração transacional da tabela de assinaturas e versionamento de preço/limite/benefícios por contrato. Pode criar, editar e arquivar planos; arquivar não interrompe contratos e novos clientes não contratam versões arquivadas.
- UI shadcn compacta, branco e acento verde: diálogo Gerenciar planos, seletor de concessão e ação contextual Prorrogar 7 dias. Backend mantém a lógica financeira sem página extra.
- **30/30** testes específicos (inclui regressão v13→v15) de serviço e HTTP em sandbox Node24. E2E total, CircleCI da HEAD, restore criptografado e cobrança por gateway **ainda não validados**. Build e lint do frontend PASS no sandbox Node24. Suíte completa \`npm test\` falhou inicialmente por expectativa antiga de migrações 1–12 em \`admin-hardening.test.mjs\`; teste atualizado para 1–15, mas a suíte total não foi repetida após a correção. **Sem merge**.
- Documento: [BILLING_RECOVERY_AND_PLANS_2026-11-20.md](BILLING_RECOVERY_AND_PLANS_2026-11-20.md).

---

## 2026-11-20 • Catálogo comercial e central de assinaturas (branch em revisão)

- Pesquisa de preços públicos Consumer, Goomer, Saipos, Anota AI e Foody Delivery, com propostas Core R$ 79,90, Pro R$ 149,90 e Prime R$ 249,90 mensais. Cenários de margem **estimados**, não lucro comprovado; documentação `BILLING_PLANS_2026-11-20.md`.
- Nova migração SQLite v13 com licenças, eventos de faturamento e chaves de idempotência. Backend permite trial único de 14 dias, cortesias de 30 dias e cancelamento, exclusivo ao proprietário ativo da plataforma com MFA em produção e revalidação de sessão transacional.
- Nova tela shadcn `/superadmin/billing`, catálogo e consulta de empresas com concessão manual auditada. Não gera pagamentos nem falsifica MRR; Food operacional e limites de recursos ainda não implementados.
- Testes de serviço 11/11 e HTTP 4/4 em sandbox Node24. Sem build/E2E completo da HEAD, CI CircleCI, gateway e deploy verificados; **não mesclar ou cobrar clientes com base nesta branch**.

---

## 2026-11-20 • Homologação adversarial de segurança (branch em revisão)

- Reproduzida falha TOCTOU: requisição HTTP de criação de empresa terminava após perda de privilégio e podia criar empresa sem autorização atual. Correção transacional para CRUD, provisionamento e mutações de equipe.
- Em produção, operações de plataforma exigem MFA do administrador no momento da gravação, além da validação inicial. Testes adversariais para concessão/revogação de papéis e convites.
- Banco SQLite protegido por modo `0600` e abertura sem seguir symlink, com regressões para DB/WAL/SHM e arquivo legado permissivo.
- QA final isolado e sequencial após todos os ajustes: **151/151 Node** (18 novas verificações), **9/9 produção simulada**, **7/7 stress**, **4/4 recuperação**, **53/53 E2E**, **4/4 browsers**; build, lint e `npm audit` (zero vulnerabilidades reportadas) aprovados. **CircleCI remoto não confirmado; não mesclado à main.**
- Relatório detalhado: [SECURITY_DEEP_HOMOLOGATION_2026-11-20.md](SECURITY_DEEP_HOMOLOGATION_2026-11-20.md).

---

## 2026-11-19 • Central de Segurança Superadmin (PR empilhada em revisão)

- Página `/superadmin/security` reconstruída no design branco/verde com estado de MFA, resumo de códigos de recuperação, navegação para autenticação, WhatsApp, senha e sessões.
- Estado de consulta de MFA **falha fechado**: indisponibilidade da API exibe erro/retry e impede alterações de credenciais ou vínculo WhatsApp enquanto o segundo fator não é conhecido.
- Troca de senha exige confirmação correspondente no frontend, além da validação real do servidor; MFA desabilitado tem confirmação explícita.
- Novo encerramento global de sessões usa a API protegida preexistente `POST /api/auth/logout-all`, que exige senha/MFA e já revoga convites pendentes de proprietários de plataforma.
- Seis testes E2E foram escritos **e aprovados** em sandbox Node 24: 6/6 dirigidos, 53/53 suíte Playwright completa, 4/4 cross-browser, 133/133 Node, 9/9 produção simulada, 7/7 estresse, 4/4 recovery; build, lint e npm audit PASS. CircleCI exato não confirmado (conector GitHub 403).
- Ainda pendente para liberação comercial: verificar CircleCI remoto e testes visuais reais 390/768/1440, WhatsApp Meta e infraestrutura HTTPS/backup offsite. Os testes em sandbox não substituem produção. Detalhes em [QA_SECURITY_CENTER_2026-11-19.md](QA_SECURITY_CENTER_2026-11-19.md).

---

## 2026-11-19 • Auditoria ultra de Superadmin e convites (branch independente)

- **Corrigido commit parcial de conta Superadmin/owner** quando convite expira durante a aceitação: rejeição provoca rollback, sem deixar conta privilegiada órfã. Teste adversarial reproduziu a falha antes de corrigir; novo teste percorre seis fronteiras temporais.
- Rejeição de e-mails com caracteres de controle C0/C1 para proteger identidade, convites e logs; teste de regressão RED/GREEN.
- Cronologia de eventos administrativos corrigida para timestamps monotônicos em convites e alterações de acesso, mesmo em ações no mesmo milissegundo; dois testes RED/GREEN.
- QA da branch: **133/133 Node**, **47/47 Playwright E2E**, **4/4 cross-browser**, **9/9 produção simulada**, **4/4 recuperação SQLite**, **7/7 estresse**, lint/build e npm audit aprovados em sandboxes. CircleCI exato do SHA final e WhatsApp real **não comprovados**. Sem merge, sem deploy.
- Relatório: [SECURITY_AUDIT_ULTRA_2026-11-19.md](SECURITY_AUDIT_ULTRA_2026-11-19.md).

## 2026-11-19 • Auditoria adversarial do Superadmin/convites (branch de segurança)

- Identificadas e corrigidas **10 reproduções de falhas** em convites administrativos, atribuição de papéis, recuperação de conta, MFA, retenção de auditoria e janela de limites WhatsApp.
- Anulação atômica de convites pendentes por emissor (rebaixamento, revogação, senha, MFA, logout-all e CLI), bem como por destinatário (promoção/revogação direta).
- Auditores mantêm e-mail destinatário mesmo após expiração da tabela de convites; os limites de OTP compartilhados respeitam a janela de 60 minutos.
- QA em sandbox: 10/10 novos testes PASS após reproduzir falhas anteriores, `npm test`, 9/9 produção simulada, 4/4 recuperação, 7/7 estresse, build, lint, audit e E2E PASS. Compatibilidade cross-browser repetida e **4/4 PASS**; E2E completo **47/47 PASS**; CircleCI ainda pendente e sem merge.
- Detalhes: [SECURITY_AUDIT_COSMIC_2026-11-19.md](SECURITY_AUDIT_COSMIC_2026-11-19.md).

## 2026-11-19 • Convites completos da equipe administrativa (branch empilhada sobre PR #130)

- Gestão shadcn de convites globais: criação, link copiado uma vez, status, pesquisa, paginação, reemissão, revogação e auditoria; UI de aceitação independente.
- Migração SQLite v12 para `platform_admin_invitations`, tokens somente hash SHA-256, OTP HMAC 5min, cooldown/tentativas/limites, validade 48h e transações.
- Conta existente confirma e-mail da própria sessão, senha e MFA; conta nova requer verificação do número pelo provedor Meta configurado antes de criar conta. MFA obrigatório para acesso Superadmin em produção.
- Testes isolados: **118/118 Node**, **9/9 produção simulada**, **4/4 recovery**, **7/7 stress**, **2/2 E2E direcionados**, suíte E2E integral PASS, build e lint PASS. Meta real e CircleCI remoto ainda pendentes; sem merge.
- [Guia técnico](PLATFORM_ADMIN_INVITATIONS.md), [QA executado](QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md). Não implementa Planora Food.

## 2026-11-19 • Equipe administrativa da plataforma, shadcn e RBAC v11 (branch de desenvolvimento)

- Gestão real de administradores do **Planora**, separada dos vínculos das empresas: cargos proprietário, administrador e leitura; listagem, busca, paginação, indicadores, histórico.
- UI shadcn `Organização → Equipe administrativa`, design branco com acentos verdes, modais confirmados com senha/MFA; role viewer oculta botões de criação/edição e é barrada na API.
- Backend SQLite v11, operações com transação + auditoria; last-owner e autoalteração bloqueados, sessões revogadas após mudança de cargo/acesso, Origin exata, senha com rate limit e MFA.
- Promove somente conta ativa previamente criada; convites/provisionamento público de administradores continuam ausentes.
- **QA isolada:** Node v24.22.3, `npm test` 110/110, `test:production` 9/9, `test:recovery` 4/4, `test:stress` 7/7, Playwright 46/46, cross-browser 4/4, build/lint/sintaxe PASS e npm audit 0 vulnerabilidades detectadas. CircleCI remoto pendente, sem merge. [QA](QA_PLATFORM_ADMIN_TEAM_2026-11-19.md).
- Documentação: [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md).

## 2026-11-19 • PR #129: recuperação de convite e defesa contra OTP inválido

- API de criação de empresa sinaliza replay sem recuperar ou revelar o convite de uso único.
- Superadmin recebe caminho claro para reemitir convite se a primeira resposta foi perdida na rede.
- Nova pré-validação transacional de código WhatsApp antes de gerar hash de senha; limite de 5 erros com regressões.
- QA novo: 79 testes Node selecionados + 2 de UI + 9 produção simulada + 7 stress + 4 recovery, todos aprovados em sandbox Node24, hashes de 6 arquivos comparados com GitHub.
- [Registro de QA](QA_OWNER_ONBOARDING_2026-11-19.md). QA integral concluída: **103/103 Node**, **45/45 Chromium E2E**, **4/4 compatibilidade cross-browser**, lint, build, instalação limpa e auditoria npm (0 vulnerabilidades). Ainda pendentes: CircleCI remoto comprovadamente verde na HEAD, WhatsApp real e infraestrutura/validação comercial.

## Homologação isolada de correções (19/11/2026, schema v9)

Commit de código validado: `4ed2a22aa436c87858b3747113ec9682be1f0be1`. A cópia isolada em Vercel Sandbox Node.js v24.22.3 teve **139/139 arquivos de código/configuração/testes selecionados comparados por SHA do GitHub**. Resultados reais: **91/91 testes Node**, **9/9 em produção simulada**, **7/7 stress determinístico**, **4/4 backup/recuperação**, **45/45 E2E Chromium**, **4/4 compatibilidade Chromium/Firefox/WebKit/mobile**, `npm run lint` aprovado, `npm run build` aprovado e `npm audit --audit-level=moderate` aprovado (sem alertas).

Reparos incluídos na PR #127: estado concorrente do provisionamento preservado, fila persistente criptografada e idempotente de OTP WhatsApp, resistência à enumeração por latência do provedor, reenvio com backoff, desvinculação com provedor desativado, MFA do Superadmin obrigatório no contexto de produção, limite de hash custoso, dependências de desenvolvimento corrigidas, ESLint como gate no CircleCI, remoção de dependabot GitHub Actions e desafio de vínculo isolado por sessão com migração v9. A `main` permanece intacta.

**Não confundir testes isolados com publicação/homologação real**: o CircleCI remoto do SHA final não foi confirmado; faltam credenciais Meta, envio e recebimento real de templates, infraestrutura HTTPS/offsite, observabilidade e ensaio de incidentes. Nada do Food operacional foi implementado. Produção comercial permanece NO-GO.


## 2026-11-19 • Correções P1/P2 da auditoria (PR #127)

- Provisionamento concorrente não desfaz mais resultado pronto; regressão de corrida adicionada.
- WhatsApp: outbox cifrada e persistente com emissão idempotente, sem espera de envio no HTTP, backoff e retomada após reinício; desvincular funciona sem Meta; MFA exigido para Superadmin em produção.
- Reduzido risco de saturação por hash de nova senha. Dependência CLI shadcn removida do build; CSS local MIT e comando gerador sob demanda, ESLint 10, CircleCI com lint e auditoria completa das dependências.
- Código sujeito à validação integral desta HEAD; Meta real, CI remoto, revisão e deploy permanecem bloqueados.

## 2026-11-19 • QA de autenticação WhatsApp após proteção de sessão

- Código `b03fdedd` confirmado no sandbox Node 24 com 136/136 arquivos conferidos; 83 Node, 44 E2E Chromium, 4 compat, 9 produção simulada, 7 stress, 4 recovery, build e audit produção PASS.
- Não houve integração real com Meta, CI remoto CircleCI confirmado ou deploy. PR #127 aberta, `main` intacta.

## 2026-11-19 • Reforço da segurança de vínculo WhatsApp

- O OTP usado para **vincular** WhatsApp à conta é vinculado por HMAC à sessão exata que aprovou senha/MFA, sem persistir token de sessão em texto.
- Impede confirmar o vínculo com outra sessão válida do mesmo usuário e reutilizar OTP depois de logout/login. Dois testes HTTP de regressão adicionados.
- Nenhuma mudança de schema nem credenciais reais; CI somente CircleCI e testes locais devem ser reexecutados nesta HEAD.

## 2026-11-19 • Login WhatsApp OTP v7 na PR #127

- Criadas rotas de vínculo/verificação/desvínculo e login com OTP oficial WhatsApp Cloud API, código HMAC de uso único, expiração em 5 minutos e rate limits persistentes; MFA permanece obrigatório quando ativo.
- Migração SQLite v7 aditiva, opção no login, seção Segurança e configurações opcionais do provedor Meta. Não foram usadas credenciais reais; a operação fica desligada sem elas, e mensagens Meta podem ter custos.
- QA de código em sandbox Node 24.22.3, com arquivos íntegros de base, **81/81 Node**, **44/44 E2E Chromium**, **4/4 compat**, **9/9 produção simulada**, **4/4 recovery**, **7/7 stress**, build PASS e audit produção 0 alertas. **CircleCI remoto, entrega Meta real, revisão e release ainda pendentes**. [Guia](WHATSAPP_AUTH.md).

## 2026-11-19 • CircleCI definido como único CI automático (PR #127)

- Decisão expressa: **não usar GitHub Actions**; a pipeline de testes do Planora é a configuração versionada `.circleci/config.yml`, job `planora-quality`.
- Excluído o workflow `.github/workflows/auth-check.yml` **somente na branch da PR**; a `main` permanece inalterada até merge revisado.
- A configuração CircleCI mantém um job único Docker Medium com Node 24 verificado e suites Node, produção simulada, stress, recovery, build, audit, Chromium e compatibilidade entre navegadores. Adicionada identificação do checkout por SHA nos logs.
- Testes integrais anteriores (73 Node, 42 Chromium etc.) foram executados em sandbox isolado no commit anterior de código. **O novo SHA do CircleCI ainda precisa de run remoto confirmado**, com link e status; nenhum deploy/merge autorizado.

## 2026-11-17 • Retenção de convite e QA focal, ainda sem release (PR #127)

- O backend agora elimina registros de convites **30 dias após sua expiração**, durante o prune de autenticação e na criação autorizada de novos convites, preservando as trilhas `tenant_audit`.
- Dois testes novos em `tests/invitation-retention.test.mjs` + regressão de produção `tests/production/invite-identity.test.mjs`.
- **21/21 PASS em Node 24.22.3** para as 5 famílias focalizadas (api, team, provisioning, invitation-retention, production/invite-identity). **Não** declarar suíte integral da HEAD aprovada, E2E repetido ou CircleCI verde; sandbox encerrou antes da ampliação.
- Novo runbook: `docs/SUPERADMIN_RELEASE_GATE_2026-11-17.md`. Produção NO-GO e PR aberta.

## 2026-11-17 • QA adicional de identidade e release gate do Superadmin (PR #127)

- Adicionado `tests/production/invite-identity.test.mjs`: **1/1 PASS em Vercel Sandbox com Node v24.22.3**; checa proteção do cadastro por convite, conta existente autenticada, Origin, ausência de consumo do convite negado. Foi um teste focal novo, **não** reexecução integral do projeto.
- Criado `docs/SUPERADMIN_RELEASE_GATE_2026-11-17.md`: inventário do Superadmin, bloqueios G0/G1/G2 e próximos recursos G3 explicitamente distintos.
- Ainda **NO-GO**: PR sem merge, CI CircleCI da HEAD não confirmado, Actions sem runner, sem host HTTPS/backup offsite/identidade independente e revisão externa. Nenhum Food operacional adicionado.

# Changelog do Planora

## Fechamento de Superadmin: QA e identidade por convite (17/11/2026)

A branch da PR #127 passou por uma nova revisão com as skills de React/Vercel, Apple Design e design engineering. Correção `9f8dedf`: bloqueio em produção para cadastros novos apenas pela posse do link de convite, mantendo contas existentes autenticadas; contrato `selfRegistrationAllowed` e orientação visual. Foi verificado em sandbox Node24: 55/55 testes Node presentes na cópia, build TypeScript/Vite PASS (2.096 módulos), 42/42 E2E Chromium, audit de deps produção 0 vulnerabilidades reportadas, produção 8/8, stress 7/7, recovery 4/4. Há também correção do breadcrumb de Relatórios com novo E2E. **Não extrapolar contagens da cópia parcial para o conjunto inteiro do repositório, nem confundir com CI remoto.** GitHub Actions run `44149476494` falhou em dois jobs sem etapas; CircleCI atual ainda não pôde ser verificado. Consulte [RELEASE_GATE_SUPERADMIN_2026-11-17.md](RELEASE_GATE_SUPERADMIN_2026-11-17.md). **NO-GO em produção e nenhuma operação Food implementada.**

> Registro de marcos verificáveis. **Não** confundir merges com homologação de produção. A base tem histórico de mudanças antes desta organização; esta página não pretende reconstruir cada commit antigo.

## 2026-11-17 • Race conditions de autenticação + homologação integral (PR #127, branch)

- Cobertos três cenários antes vulneráveis por credenciais obsoletas durante scrypt: senha trocada durante login, MFA ativado durante login e sessão revogada durante alteração de senha; testes vermelhos antes e verdes depois da correção.
- Login revalida hash e MFA sob transação antes de criar sessão; ações sensíveis revalidam sessão/credenciais, troca de senha usa guarda contra sobrescrita concorrente.
- Reconstrução exata da cópia executável do commit `6a0de7cd881b9719c995ceef6baff8b0385b0af3` (149/149 hashes) e homologação: **67 Node, 43 Chromium E2E, 4 browsers, 8 produção, 7 stress (1.3 milhão de verificações), 4 recovery, build PASS, audit prod 0 vulnerabilidades reportadas**. Evidência: [HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md).
- PR #127 não integrada à main; GitHub Actions falha sem steps e CircleCI da HEAD não comprovado. Produção NO-GO; Food operacional fora do escopo.

## 2026-11-17 • Hardening adicional de backup/restore (PR #127, branch)

- Fechado risco de TOCTOU/symlink no destino: escrita do backup/restore pelo mesmo descriptor exclusivo `wx`, sem reabrir com `w`; `fsync` de arquivo e remoção em caso de falha.
- Adicionada regressão HTTP-independente para impedir sobrescrita e escrita por symlink; segundo sandbox Node 24: **4/4 backup/persistência, 4/4 recovery e 7/7 stress** com 1.300.000 verificações.
- Commit do código testado: `eee3f04c122d22083865e4e42eded824866c058d`. Os 63 testes Node completos, 43 Playwright e build mencionados abaixo são de snapshot anterior; nova suíte integral/CI remoto não confirmada depois desse ajuste.
- **Nada de Planora Food operacional, deploy ou merge na main.**

## 2026-11-17 • Homologação e acessibilidade final da fundação (PR #127, branch)

- Corrigido landmark `main` duplicado no shell do Superadmin; mantido layout branco e scroll original. Testes Playwright de relatórios aguardam login completo e tratam múltiplos eventos legítimos do mesmo cadastro.
- Revisão de regressão do convite por POST JSON com token protegido; fluxo E2E completo verificado.
- QA isolado na base de código `548c02f65b4e62ea0c400d4af9cca9d1755ed8e7`: 134/134 hashes, 63/63 Node, 43/43 Chromium E2E, 4/4 browsers, 8/8 produção, 4/4 recovery, 7/7 stress (1.300.000 checks), build PASS, audit produção 0 vulnerabilidades reportadas. Consulte [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md).
- **Não foi feito merge nem deploy**; CI remoto da HEAD final e `main` pendentes. **Sem operação Planora Food**.

## 2026-11-17 • Endurecimento de segurança dos convites (PR #127, branch)
- Corrigido fluxo de prévia de convite: o token bearer deixa de circular na URL HTTP e passa a ser enviado em JSON via `POST /api/team/invitations/preview` (Origin exata, corpo validado). A rota GET anterior retorna 404.
- Testes HTTP de regressão cobrem prévia, token inválido, Origin forjada e inexistência de endpoint URL com token; documentação API, segurança e equipe atualizada. Testes remotos da nova HEAD ainda aguardam confirmação.

## 2026-11-17 • Equipes v5 + provisionamento técnico v6 (branch, ainda não integrado)

- Equipes/cargos por empresa com convites por link, gestão proprietário/gerente, onboarding e acesso dos funcionários, sem dados privados em bypass Superadmin.
- Migração SQLite v6: `company_provisioning`, `food_workspaces`, `food_categories`, `food_tables`, inicialmente vazias. Cadastro de empresa agora cria workspace técnico atomica/idempotentemente, com retry administrativo para legadas.
- API de leitura do estado do workspace isolada por membership e UI de estrutura/retry; `setup_status=ready` não equivale a PDV ou atendimento em operação.
- Endurecimento do serviço de equipe para reconfirmar papel de Superadmin e teste de regressão contra revogação.
- Validação local isolada: 46/46 testes backend selecionados, TypeScript/Vite build PASS (2.092 módulos); `npm test` 55/56 na cópia efêmera, com única falha por imagem `.webp` **não copiada**, não por regressão de lógica identificada. E2E/CI remoto no HEAD v6 ainda pendentes.
- Documentação atualizada em [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md), [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md), API, database, frontend e handoff. **Não fazer merge/afirmar produção sem validação faltante.**

## 2026-11-16 • Fundação multiempresa com isolamento lógico (migração v4, PR #126)

- Associação explícita `(company_id,user_id)` e `tenant_audit` com FKs/índices, migração v4 aditiva. Nenhum membership é concedido silenciosamente a empresas existentes.
- Contexto tenant no servidor, sem acesso automático de Superadmin, rota GET de empresas vinculadas, GET/PATCH de settings isolados por empresa com owner para escrita, checagem dupla e auditoria.
- Resumo administrativo de estrutura por empresa, modal shadcn no Superadmin com vínculos e defaults reais, visual branco e acentos verdes.
- Testes de acesso horizontal, revogação, empresa inativa e schema, testes de navegador, docs [TENANCY.md](TENANCY.md). **Gestão de membros, papéis reais de funcionários e provisionamento Food ainda pendentes**.

## 2026-11-16 • Integrações gratuitas reais no Superadmin (PR #125)

- WhatsApp click-to-chat: links externos oficiais para contatos com DDD válido, abertura após clique, sem mensagens automáticas.
- Exportação de cadastros para Excel/Google Sheets via CSV, autenticação Superadmin, filtro nome/status, mitigação de CSV injection, auditoria e streaming.
- Rota `/superadmin/integrations`, navegação, ações em Empresas e textos diferenciando Disponível de Planejado.
- Novos testes HTTP e Playwright; consultar PR da feature e validações realmente executadas. Nenhum OAuth, WhatsApp Business API, cobrança ou sincronização foi contratado/ativado.
- Documentação: [INTEGRATIONS.md](INTEGRATIONS.md), API, frontend e handoff.

## 2026-11-16 • Alternativa de CI gratuito preparada

- Nova configuração `.circleci/config.yml`: job único no CircleCI Free, Docker Medium com imagem Playwright oficial `v1.65.1-noble`, instalação reprodutível, testes HTTP/SQLite, TypeScript/Vite, auditoria de produção e Chromium.
- Novo [CIRCLECI.md](CIRCLECI.md): ativação na conta, cota gratuita, cuidados contra cobranças, diagnóstico de builds e critérios de sucesso.
- Nenhuma alteração na lógica do ERP; o GitHub Actions anterior permanece.
- **A configuração foi adicionada ao repositório, mas não representa integração ativa ou CI verde.** É necessário conectar o repositório privado no CircleCI e comprovar ao menos um pipeline verde em `main`.

## 2026-11-16 • Base Superadmin reforçada (PR #122)

Commit integrado na `main`: `fd9dff4bb1492d9bac392a3601bfc78f8cfecc45`.

- Idempotência persistente no cadastro de empresa, com replay 200 e conflito 409; configurações padrão por empresa e `setup_status` separado.
- Migração SQLite v3 e índices de auditoria; trilha de mudanças de status com valores anterior e novo.
- Dashboard com atividade administrativa real, saudação/CTA, ajustes de tema branco e estados de setup visíveis.
- Rotas `/superadmin`, `/superadmin/companies`, `/superadmin/security` via history; ajustes de atalhos.
- MFA TOTP opcional em UI com QR gerado localmente, recuperação e gerenciamento de senha.
- Regressões adicionais HTTP/SQLite, QR e Playwright; documentação técnica de autenticação atualizada.

**Evidência isolada (branch do PR #122):** Node 24.22.3, `npm ci` 521 pacotes, `npm run build` aprovado, `npm test` 33/33, `npm audit --omit=dev --audit-level=high` zero alertas, `npm run test:e2e` 4/4. Não há certificação de produção.

**Pendência conhecida:** GitHub Actions na `main` reporta `failure` sem runner (`runner_id=0`, `steps=[]`) inclusive após o merge; infraestrutura e gates de produção não homologados.

## 2026-11-16 • Duas auditorias anteriores

Documentos [AUDIT_REMEDIATIONS.md](AUDIT_REMEDIATIONS.md) e [AUDIT_SECOND_PASS_2026-11-16.md](AUDIT_SECOND_PASS_2026-11-16.md) registram pontos de intervenção e limites; são snapshots e devem ser lidos com as ressalvas de versão e CI.

## 2026-11-16 • Projeto documentado para continuidade

- `AGENTS.md` transformado em contrato de onboarding para IA.
- `README.md` e `docs/README.md` como entradas.
- Handoff, escopo produto, arquitetura, mapa, banco, API, segurança, frontend, desenvolvimento, troubleshooting, decisões, roadmap e critérios de teste/deploy consolidados.
- Documentos legados rotulados como históricos quando necessário.
- **Mudança exclusivamente documental; não implica módulo novo nem sucesso adicional no runtime.** O conjunto documental foi submetido na **PR #123**; verificar seu estado/merge no GitHub antes de referir como publicado na `main`.

## Convenção para novos marcos

- Data/PR/SHA exatos;
- Alterações **implementadas**, distinguindo intenção futura;
- Migrations e contratos alterados;
- Testes que foram **efetivamente executados** com ambiente/resultados;
- Regressões/riscos pendentes, especialmente deploy, CI, segurança e dados.
