# Triagem das 20 issues abertas + status das PRs #199/#202/#134

> Documento de trabalho — 05/12/2026, HEAD `main` `3ef74f1baa663bb0b165b104ec4c04596f930425`.
> **Nenhuma issue foi fechada e nenhum comentário foi postado.** Esta triagem é só documentação para o Jonas decidir.
> Leitura das issues feita via GitHub read API (título + corpo). O estado "entregue na main" foi conferido contra o código no HEAD (`server/routes/food.mjs`, `server/food-*.mjs`, `server/db-schema.mjs`, `src/components/food/`).

## 0. Bloqueador desta leva (branch não criada no GitHub)

A criação da branch `chore/planora-missing-fixes-20261205` a partir da `main` falhou:

```
failed to create branch: POST https://api.github.com/repos/socketzdev/planora-erp/git/refs:
403 Resource not accessible by integration []
```

Leitura: a leitura via GitHub funciona (OAuth conectado como `socketzdev`), mas a **escrita via GitHub App não tem acesso a este repositório** — provavelmente a instalação do app Meta Muse AI não inclui `socketzdev/planora-erp` ou não tem permissão de conteúdo. Para destravar, o Jonas precisa abrir o link de instalação e conceder acesso ao repositório:

- https://github.com/apps/meta-muse-ai/installations/new

Os arquivos desta leva estão prontos para subir em `workspace/planora-missing-fixes-20261205/docs/` (`FILE_MAP.md`, `ARCHITECTURE.md`, `PRODUCT.md` atualizados + este arquivo). Depois do acesso, o fluxo é: criar a branch a partir da `main`, subir os 4 arquivos, abrir PR draft para `main` sem merge.

## 1. Achado geral da triagem: premissas desatualizadas

Três issues P0 citam uma arquitetura que **não existe na `main` atual** (Better Auth, PostgreSQL, RLS, papel `planora_runtime`):

| Issue | Premissa no texto | Realidade na `main` |
|---|---|---|
| #66 | Better Auth + tenant compartilham papel `planora_runtime`; RLS | Auth própria (`server/store.mjs`, `password.mjs`, `mfa.mjs`); SQLite único, sem Postgres, sem RLS, sem Better Auth |
| #78 | Better Auth `phoneNumber`, desafio HMAC em PostgreSQL | SQLite; `server/whatsapp.mjs` próprio com `whatsapp_challenges`/`whatsapp_limits` |
| #22 | "Outbox PostgreSQL transacional" | SQLite; fila em `food_print_jobs` + `food_operation_keys` |

Consequência: **#66, #78 e #22 precisam ser revalidadas/reescritas antes de qualquer trabalho** — o problema de fundo (isolamento de identidade, login por telefone, fila de impressão) continua válido, mas os critérios de aceite citam componentes inexistentes. Não estimar nem priorizar essas issues pelo texto atual.

## 2. Triagem issue a issue

| # | Título (resumo) | Estado vs. HEAD | Recomendação |
|---|---|---|---|
| #66 | P0 Segregar credenciais identidade/runtime | Problema real, premissa desatualizada (ver §1) | **P0 — revalidar primeiro**: reescrever critérios para SQLite/auth própria; depois projetar separação (ex.: DB/arquivo separado para identidade, ou ao menos usuário SO/serviço separado + rotação). Não fechar |
| #67 | P0 Recuperação administrativa de MFA + auditoria externa | Nada disso existe na `main` | **P0** — manter como item de segurança principal. Critérios bons e atuais |
| #33 | P0 Segurança: recuperação MFA, isolamento de identidade, auditoria | Guarda-chuva que **sobrepõe #67 (MFA recovery + auditoria) e #66 (isolamento)** | **Duplicada em partes**: converter em épico/tracker apontando para #66 e #67, ou fechar como duplicada com links, **só com decisão do Jonas**. Não trabalhar nela diretamente |
| #34 | P0 Piloto real, backup/restauração, monitoramento | Nada homologado; é o gate de produção | **P0** — manter; é o item que prova todo o resto. Depende de #68 (staging) antes |
| #32 | P0 Superadmin: ativação e provisionamento sem gateway | **Parcialmente entregue**: cadastro, trial 14d, provisioning v6, status manual e auditoria existem | **Revalidar e estreitar**: falta confirmar transição `pending → active` explícita com MFA + auditoria e cotas de módulos. Se confirmado, fechar o que já existe e manter só o gap |
| #78 | P0 Login por celular + WhatsApp inbound | Decisão de produto + premissa desatualizada (§1); OTP WhatsApp já existe como código, mas outbound via Meta, não inbound gratuito | **Decisão do Jonas antes de priorizar**: confirmar se phone-first continua sendo a direção (muda identidade de conta, recuperação e LGPD). Não iniciar sem ADR |
| #68 | P1 Impressora física e escala SSE em staging | Nada homologado em hardware real | **P1** — manter; pré-requisito do piloto #34 |
| #35 | P1 Caixa manual + pagamentos divididos + conciliação | **Núcleo entregue (fase 2, v19+v22)**: turnos, pagamentos parciais, divisão por pessoa/item, conferência, fechamento com quitação | **Estreitar, não fechar**: faltam conciliação real (ver #25), sangria/suprimento auditados e extratos. Renomear o escopo restante |
| #36 | P1 Fichas técnicas e estoque automático | **Núcleo entregue (fase 3, v20)**: fichas, baixa atômica, reversão pré-preparo, alertas | **Estreitar, não fechar**: faltam margem/custo, política de estoque insuficiente configurável, retorno de fornecedor/compra e testes de concorrência |
| #25 | Conciliação de pagamentos e registro manual | Nada implementado: pagamento é só registro manual do operador | **Manter** — é o complemento de #35; depende da decisão de gateway vs. manual |
| #37 | P1 Entrega, agendamento e fiscal fora do gateway | **Parcial**: delivery, bairros/taxa/ETA e courier existem; **faltam** agendamento/reservas e qualquer obrigação fiscal | **Estreitar**: separar em (a) reservas/agendamento e (b) fiscal — hoje estão misturados |
| #41 | P1 Food mobile-first: app garçom, realtime, UI premium | **Parcial**: garçom/entregador web mobile existem; **faltam** app nativo (ou decisão documentada de não fazer), SSE real e UI homologada | **Manter como épico**; depende de #23/#29 (realtime) e #80 (UI). Exigir decisão RN/Expo vs. web |
| #44 | Planora AI OS — motor de habilidades com aprovação humana | Nada implementado | **Congelar** — não fazer antes do MVP Food homologado e do primeiro cliente |
| #45 | Planora AI — qualidade, custos, LGPD, Gemini | Nada implementado | **Congelar** — é o gate de #44; manter aberta como checklist de homologação futura |
| #29 | SSE autenticado por tenant/filial | Polling ~3,5s hoje; SSE não existe | **Manter como canônica de realtime** (mais nova e com estado atual) |
| #23 | SSE autenticado para mesas/eventos | Mesmo objetivo de #29 | **Duplicada de #29** — fechar como duplicada apontando para #29, só com decisão do Jonas |
| #28 | Fila transacional de impressão ESC/POS | Fila transacional existe (v18/v21), mas sem ESC/POS e sem confirmação física | **Manter como canônica de impressão** (especificação mais detalhada) |
| #22 | Fila de comandas com agente local ESC/POS | Mesmo objetivo de #28 + premissa PostgreSQL desatualizada (§1) | **Duplicada de #28** — fechar como duplicada apontando para #28, só com decisão do Jonas |
| #24 | Homologação visual mobile + impressão (Playwright + hardware) | Nada homologado em hardware real | **Manter como checklist Food** — complementar a #80, não duplicada: #24 é o recorte Food/mobile/impressão; #80 é a QA visual de todas as telas |
| #80 | UX/Visual QA — todas as telas Apple em aparelhos reais | Nada validado em aparelho real | **Manter como canônica de QA visual**; #24 é subconjunto Food dela |

### Duplicadas prováveis (para decisão do Jonas, não fechadas aqui)
- #33 → sobrepõe #67 + #66 (converter em tracker ou fechar com links)
- #23 → duplicada de #29 (realtime/SSE)
- #22 → duplicada de #28 (fila de impressão ESC/POS)

### Parcialmente entregues — estreitar o escopo, não fechar
- #32, #35, #36, #37, #41 (ver tabela)

### Congelar (não fazer agora)
- #44, #45 (IA) — após MVP Food homologado + primeiro cliente pagante

## 3. Ordem P0 sugerida

1. **#66 — revalidar** (reescrever premissas para SQLite/auth própria) e então projetar a segregação de identidade
2. **#67** — recuperação de MFA em duas pessoas + auditoria externa
3. **#33** — decidir: tracker ou fechar como duplicada de #66/#67
4. **#32** — revalidar o que já existe; fechar o gap restante (transição explícita com MFA)
5. **#68** — staging de impressora + SSE (pré-requisito do piloto)
6. **#34** — piloto real (gate de produção)
7. **#78** — só após decisão de produto + ADR (phone-first muda identidade, recuperação e LGPD)

Depois: #35/#36 (escopo restante), #25, #37, #29, #28, #24/#80, #41. Por último: #44/#45.

## 4. Status das PRs abertas #199 / #202 / #134

Verificado em 05/12/2026 via API de leitura do GitHub. **Limitação: os status de checks/CI não são retornados por essa API** — as validações abaixo são as declaradas nos corpos das PRs, não confirmação independente. CI oficial (CircleCI) de nenhuma das três foi confirmado verde no SHA exato.

| PR | Head / base | Tamanho | Estado | Veredito |
|---|---|---|---|---|
| #199 pizzas P/M/G/GG/EGG | `feat/food-pizza-sizes-p-m-g-gg-egg-20261122` @ `2dbe13a9…` / `main` @ `3ef74f1b…` (base = HEAD atual, não desatualizada) | +355/−54, 17 arquivos, 23 commits | aberta, não draft, `mergeable_state: unstable` (sem conflito indicado) | **Precisa de CI**: Vercel READY no SHA + `npm test/test:production/test:stress/test:recovery/lint/build` declarados sem falha; Playwright e CircleCI explicitamente não verificados. Migração v24 aditiva. Próximo passo: CircleCI verde + Playwright no SHA exato |
| #202 reparos de Mesas/comanda/garçom | `fix/food-tables-full-review-20261123` @ `288cf377…` / base = branch da #199 @ `2dbe13a9…` | +409/−60, 18 arquivos, 29 commits | aberta, não draft, `mergeable_state: unstable` | **Empilhada sobre #199 — não mergear antes dela**; depois, mudar a base para `main` e re-verificar CI. Vercel READY no SHA; Playwright/iPhone e CircleCI não confirmados (403 ao consultar status) |
| #134 central de segurança redesenhada | `feat/superadmin-security-rebuild-20261119` @ `0b1f0353…` / base = branch #133 @ `bf3a0bb7…` | +1169/−207, 13 arquivos, 25 commits | aberta, não draft, `mergeable_state: clean` | **Pronta para revisão (com rebase recomendado)**: cadeia #129→#133 toda mergeada; base atrás da `main`, sem conflito reportado. Testes declarados: 135/135 Node, 52/52 Playwright, 4/4 compat, 9/9 produção. CircleCI no SHA não verificado. Próximo passo: rebase na `main` atual + CI verde no novo HEAD |

**Ordem de merge sugerida:** #199 → (rebase #202 na `main`) → #134 (rebase na `main`). Nenhuma das três deve ser mergeada sem CI verde no SHA exato.

## 5. Falha E2E em Financeiro — investigação concluída

**Teste:** `tests/e2e/superadmin.spec.ts:85` (wait/click em `:93–96`), "Financeiro integrates plans and recovery, direct URL and header refresh".
**Histórico (CODE_AUDIT_2026-11-20.md):** E2E 53/54; `page.waitForResponse` expirou após 45s aguardando HTTP 200 de `/api/admin/billing?` depois de clicar no botão global `Atualizar dados`. A correção UI-01 (ligar o `refreshKey` do `BillingPage` ao contador global) está no código, mas a regressão continuou falhando; a causa raiz não foi determinada naquela rodada (sandbox Vercel esgotado, sem acesso ao trace).

**Investigação desta leva (só leitura estática, nenhum teste executado):** a fiação UI-01 está presente e correta no HEAD — descartadas estaticamente as hipóteses "frontend nunca dispara novo request" e "expectativa do teste errada":
- `dashboard.tsx:44,72–75,102,143`: `revision` state, `refresh()` faz `setLoading(true)` + `setRevision(v=>v+1)`, passa `refreshing={loading}` ao header e `refreshKey={revision}` ao `BillingPage`.
- `billing-page.tsx:36,39,59–78`: efeito de fetch com deps `[debounced, page, revision, refreshKey, onAccessRevoked]`, chama `billingClient.overview(debounced, page)`.
- `app-header.tsx:24–25`: botão único `Atualizar dados`, `disabled={refreshing}`; nenhum outro "Atualizar dados" na app (o botão local do Billing é só "Atualizar").
- `src/lib/api/billing.ts:55–58`: `overview()` sempre monta `/api/admin/billing?page=N&limit=25`, então o predicado do teste (`"/api/admin/billing?"`) casa com a URL real. `src/lib/api/request.ts`: fetch com `cache: 'no-store'`, sem dedupe.
- Backend: `server/routes/billing.mjs:8–21` — `GET /api/admin/billing` → `requireSuperadmin` → `billingOverview` → 200; 400 só para filtros inválidos, e `page=1&limit=25&search=''` é sempre válido.

**Causas prováveis (ranqueadas):**
1. **Mais provável — o botão do header está desabilitado quando o Playwright tenta clicar.** `disabled={refreshing}` e `refreshing={loading}`, e `loading` é o flag de carregamento inicial do overview — `true` desde o mount até `adminClient.overview()` resolver. Todas as asserções pré-clique do teste são estáticas (títulos, "Gerenciar planos") e não provam que o carregamento terminou. O `click()` do Playwright espera o botão habilitar; se o overview demorar no ambiente E2E, o timeout de 45s (`playwright.config.ts: timeout: 45_000`) expira sem que nenhum request de billing tenha sido disparado.
2. **O request dispara mas retorna não-200 (401/403/500)** — consistente com o sintoma, porque o teste nunca verifica dado de billing carregado; um fetch falhando em todo load passaria nas asserções pré-clique e travaria no `waitForResponse`. Sem gatilho estático encontrado.
3. **Backend lento/travado — improvável.** `billingOverview` é SQL de milissegundos num DB E2E quase vazio.
4. Expectativa do teste errada — descartada como causa primária. Frontend sem request — descartado estaticamente (só ocorreria via causa 1).

**Correção real proposta (não afrouxar o teste) — alvo causa 1:**
- Em `src/components/superadmin/dashboard.tsx`: separar o flag de carregamento inicial do flag de refresh em andamento — novo `const [refreshing, setRefreshing] = useState(false)`; em `refresh()` setar `setRefreshing(true)` junto com `setLoading(true)`; no `.finally()` do efeito de overview limpar ambos; passar `refreshing={refreshing}` em `:102` em vez de `refreshing={loading}`. `app-header.tsx` não muda (`disabled={refreshing}` passa a significar "refresh em andamento", não "página ainda montando"). É seguro porque `refresh()` é idempotente e o fetch de billing não depende do fetch de overview.
- **Não aplicar às cegas:** se o trace confirmar a causa 2, a correção pertence ao endpoint/auth, não ao dashboard.

**Evidência de runtime que falta (para confirmar antes de corrigir):** o trace do Playwright é retido na falha (`trace: "retain-on-failure"`). Em `test-results/` / trace viewer, verificar nesta ordem: (1) o clique em `spec:95` completou e quando (se ainda esperava "enabled" no deadline de 45s, causa 1 confirmada); (2) na aba de rede, `GET /api/admin/billing?page=1&limit=25` foi emitido após o clique, com qual status e timing (sem request → causa 1; não-200 → causa 2); (3) snapshot no momento do clique: botão desabilitado? erros de console / falha em `GET /api/admin/overview`; (4) log do servidor de API no horário da execução.

**Nenhuma alteração foi feita no teste nem no código.**
