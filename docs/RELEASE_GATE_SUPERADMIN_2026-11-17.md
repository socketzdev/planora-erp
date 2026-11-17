# Superadmin: rodada de revisão, skills e gates de liberação (17/11/2026)

> **Atualização de QA ao fim da revisão de 17/11/2026:**
> - `npm test`: **57/57 PASS** nos testes reconstruídos na rodada, **após** inclusão de limpeza de convites expirados em `server/store.mjs`/`server/team.mjs`; novos dois testes de retenção cobertos. Não é a árvore inteira de testes.
> - `CI=true npm run test:e2e`: **42/42 PASS** depois da correção do breadcrumb de Relatórios (e correção do seletor do próprio teste). Esta execução ocorreu **antes** da alteração posterior de retenção no backend.
> - `CI=true npm run test:compat`: **4/4 PASS** Chromium desktop, Firefox, WebKit, Chromium mobile, após ajuste do breadcrumb e antes da retenção.
> - `npm run test:production`: **9/9 PASS** incluindo teste adicional de identidade em produção. `npm run test:stress`: **7/7 PASS**; `npm run test:recovery`: **4/4 PASS**; build TypeScript/Vite **PASS**, 2.096 módulos; auditoria de produção: zero vulnerabilidades reportadas. Esses últimos testes não são homologação de infraestrutura real.
> - QA em sandbox com dados descartáveis, Node 24.22.3 e package-lock original. GitHub Actions e CircleCI na HEAD final continuam **não homologados**; PR ainda não integrada à main, **NO-GO de produção**.


## Identificação

- PR: [#127](https://github.com/socketzdev/planora-erp/pull/127) (branch `feat/team-and-workspace-foundation-v6-20261117`), **aberta e não integrada à `main`** durante esta revisão.
- Referência funcional da rodada: `9f8dedfb461c2d585e98b8af411cab3aa5afc236`. O ajuste posterior do breadcrumb de Relatórios apenas altera UI e seu teste E2E.
- Escopo congelado: **sem implementação operacional Planora Food** (mesas, comandas, PDV, cozinha, catálogo, impressoras, pagamentos Food).
- Skills consultadas: Vercel React Best Practices (bundle, hooks, acessibilidade); Vercel Deployments/CI-CD (release checks e não promover builds sem evidência); Vercel Sandbox (QA isolado); Vercel Marketplace (integrações exigem fornecedor e credenciais); `emilkowalski/skills`: `apple-design`, `emil-design-eng`, `break-ui`. Não aceitar artefatos de skills como certificação de segurança.

## Alterações funcionais

1. **Convite de proprietário/funcionário e controle de identidade:** em `NODE_ENV=production`, quem possui somente o link não pode cadastrar uma identidade nova usando o e-mail convidado. A API responde `403 INVITE_IDENTITY_VERIFICATION_REQUIRED`, sem emitir sessão, criar usuário nem consumir token. A prévia divulga `selfRegistrationAllowed: false`, e a tela exibe o login e a orientação de solicitar conta ao operador. Contas preexistentes, ativas e autenticadas com o e-mail destinado podem aceitar. Teste cobre fluxo de produção e dev/test.
2. **Navegação:** o breadcrumb de `/superadmin/reports` agora exibe **Relatórios**, não **Visão geral**. O Playwright verifica o texto acessível do header.
3. API e UI permanecem same-origin, com roles e isolamento de tenant mantidos. Não foram ativados pagamentos, integrações externas ou autoaprovação de empresas.

## Evidências verificadas na rodada, antes do ajuste mínimo de breadcrumb

**Sandbox:** `planora-invite-qa-20261117` (Ubuntu/Linux, Node.js 24.22.3, dados locais descartáveis; arquivos reconstruídos da branch privada; lockfile original).
 
| Execução | Resultado |
| --- | --- |
| `npm ci --no-audit --no-fund` | PASS, 521 pacotes |
| `npm test` (arquivos de teste reconstruídos nesta rodada) | **55/55 PASS**. Não contar isso como a suíte completa de 69 testes esperada sem reconstruir todos os testes |
| `npm run build` | **PASS** TypeScript + Vite 8, **2.096 módulos** |
| `CI=true npm run test:e2e` (arquivos reconstruídos nesta rodada) | **42/42 PASS**, Chromium real, após instalar libs Linux no sandbox |
| `npm audit --omit=dev --audit-level=high` | **PASS**, zero vulnerabilidades reportadas |
| `npm run test:production` | **8/8 PASS**, ensaio de configuração local, não deploy em domínio HTTPS |
| `npm run test:stress` | **7/7 PASS**, 1.300.000 validações determinísticas, não usuários simultâneos |
| `npm run test:recovery` | **4/4 PASS**, dados sintéticos e WAL/backup multiprocessos |

O primeiro `npm test` na cópia parcial falhou porque faltava `tests/persistence-worker.mjs` no sandbox. Após obter esse arquivo do GitHub, a repetição deu 55/55 PASS. O primeiro Playwright falhou por biblioteca Linux `libglib-2.0.so.0` ausente, sem demonstrar falha da aplicação; instalar `npx playwright install-deps chromium` e repetir deu 42/42 PASS. Não confundir esses erros de preparação do sandbox com regressões do projeto.

## Evidência externa, limites e NO-GO de produção

- GitHub Actions **`Quality checks` run 44149476494** do commit `9f8dedf`: **failure** em ambos os jobs, com etapas **ausentes** (nenhum teste executado em runner); logs não gerados para estes jobs. Resolver configurações, habilitação, cotas ou billing do runner na conta/repositório, sem burlar checks.
- CircleCI: resultado verde *histórico* somente de SHA anterior `9a49d701cd`; status do SHA atual inacessível via API GitHub (403). Verificar na própria interface CircleCI, com SHA exato e testes, antes do merge.
- A PR #127 continua fora da main. Não realizar merge sem validação dos checks obrigatórios, revisão e acordo de release.
- Não há **deploy de produção real** verificado com DNS HTTPS/TLS, cookies no browser real, banco em volume de produção, backup offsite restaurado, monitoramento/alertas e rollback exercitado.
- Convite em produção exige conta criada previamente por operador por `npm run auth:create -- email@dominio` no host autorizado, após confirmar identidade e canal de entrega das credenciais; essa barreira não comprova e-mail por si só e não substitui prova de identidade independente ou política antifraude.
- Pentest/a11y WCAG independente, LGPD e plano de incidentes ainda pendentes.
- Planos, assinaturas e cobrança, OTP WhatsApp, webhooks e agente Gemini operacional requerem **decisões explícitas de provider, credenciais e homologação**, e não foram declarados implementados.
- Somente ensaios e dados sintéticos, nenhum cliente real foi impactado.

## Antes de liberar

1. Validar a cabeça exata da PR e repetir `npm ci`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run test:compat`, `npm run test:production`, `npm run test:recovery`, `npm run test:stress` e `npm audit` na própria pipeline remota ou executor equivalente controlado.
2. Certificar CircleCI da HEAD e resolver runners do GitHub Actions; revisar PR e só então fazer merge sujeito às proteções.
3. Exercer domínio HTTPS, cookies, Caddy/systemd, offsite restore, monitoramento e incidentes em homologação real. Executar `npm run smoke:production -- https://DOMINIO_REAL` quando houver domínio.
4. Selecionar/contratar serviços de cobrança, verificação de identidade e mensageria antes de integrar, sempre sem armazenar secrets no Git.

**Veredito:** fundação administrativa bem exercitada, **não 100% pronta para venda/produção**. As pendências de ambiente e fornecedor não são problemas que a revisão de código consegue simular ou declarar resolvidos.
