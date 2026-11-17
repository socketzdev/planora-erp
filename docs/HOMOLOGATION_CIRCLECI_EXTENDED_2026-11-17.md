# Homologação ampliada Superadmin + CircleCI (17/11/2026)

**Status:** validação funcional executada em sandbox Ubuntu/Node 24; pipeline remoto CircleCI ampliado, **status remoto dessa versão ainda não confirmado**. A execução verde anterior do CircleCI referia-se ao commit `9a49d701cd`, ANTES das novas suítes. Não afirmar sucesso remoto da nova HEAD sem ler o job no CircleCI.

## Escopo e evidência

Branch `feat/team-and-workspace-foundation-v6-20261117`, PR [#127](https://github.com/socketzdev/planora-erp/pull/127), snapshot funcional `638f12b6ec51ccffd0b362bc0cf903c3ca6a4267`. Após esse snapshot, apenas documentação de QA pode ser acrescentada. Nenhum dos testes abaixo usou credenciais reais, clientes ou bancos de produção.

Ambiente de execução: Vercel Sandbox Linux Ubuntu 26.04.1, Node.js v24.22.3, 2 vCPU / 4 GB de memória, browsers do `@playwright/test` v1.65.1 com dependências de sistema; API/SQLite descartáveis no Playwright. Uma execução temporária anterior expirou antes de retornar o resumo E2E; foi reconstruído ambiente novo e executada a suíte inteira sem aquela limitação.

| Etapa | Comando | Resultado no ambiente de teste |
|---|---|---|
| Dependências | `npm ci --no-audit --no-fund` | PASS |
| Unit, autenticação, SQLite, HTTP, backup | `npm test` | **60/60 PASS**; captura feita no snapshot anterior de adição dos últimos arquivos E2E, sem mudança nos módulos de aplicação |
| Tipos e bundle | `npm run build` | PASS (TypeScript e Vite) |
| Dependências de produção | `npm audit --omit=dev --audit-level=high` | PASS, **0 vulnerabilidades reportadas** (não é pentest) |
| Regressão completa de UI/API | `CI=true npm run test:e2e` | **39/39 PASS** (aprox. 75 s), JUnit gerado |
| Matriz do navegador | `CI=true npm run test:compat` | **4/4 PASS** (24,7 s), Chromium desktop, Firefox desktop, WebKit/Safari desktop, Chromium mobile |
| Invariantes e acessos inválidos | `npm run test:stress` | **1.300.000 verificações de propriedades** (7/7 testes Node; 9,0 s) |
| Backup criptografado em WAL e multiprocessos | `npm run test:recovery` | **4/4 PASS** (450 ms), 4 processos criando 100 empresas e 8 disputando mesma idempotência |
| SQLite WAL persistente adicional | `npm test` inclui `tests/persistence-hardening.test.mjs` | PASS, 2 testes dentro dos 60 |

**As 1.300.000 verificações não são 1.300.000 casos E2E independentes.** Os testes com processo e disco usam dados sintéticos e não reproduzem condições exatas de produção.

## Cobertura das novas homologações Playwright

Novos arquivos, somados aos testes existentes:

- `tests/e2e/expanded-admin-workflows.spec.ts`: 20 cadastros sucessivos, listagem/paginação, status, filtros, histórico separado, proteção de campos imutáveis, CSV e prevenção de fórmula, paginação inválida e 50 solicitações idempotentes simultâneas. **5 testes**.
- `tests/e2e/tenant-role-boundaries.spec.ts`: duas empresas reais em SQLite de teste, proprietários diferentes, bloqueio cross-tenant, Superadmin vs tenant, suspensão de empresa, proteção último proprietário, gerente e viewer. **2 testes**.
- `tests/e2e/mfa-recovery-lifecycle.spec.ts`: onboarding fictício, ativação MFA, solicitação de segundo fator, códigos de recuperação consumidos uma única vez, rotação e desativação. **1 teste**.
- `tests/e2e/session-revocation.spec.ts`: sessões independentes, troca de senha e logout-all revogando sessões em todos os dispositivos. **1 teste**.
- `tests/e2e/browser-compat.spec.ts`: autenticação, dashboard, listagem, segurança da conta, reload e largura sem overflow em quatro ambientes. **4 testes**, separados da suíte principal.

Total: **39 casos na suíte principal + 4 casos de matriz = 43 casos Playwright aprovados localmente**. Os cenários antigos continuam íntegros. Os testes HTTP criam dados temporários; não há testes contra serviços externos.

## CircleCI configurado

- `.circleci/config.yml`: Node.js 24 verificado por SHA-256, `npm ci`, `npm test`, `npm run test:stress`, `npm run test:recovery`, `npm run build`, `npm audit`, `npm run test:e2e`, `npm run test:compat`.
- `playwright.config.ts` e `playwright.compat.config.ts`: arquivos JUnit em `test-results/` e trace/screenshot em caso de falha; `store_test_results` e `store_artifacts` publicam evidências na plataforma.
- Uma única instância Docker Medium com imagem `mcr.microsoft.com/playwright:v1.65.1-noble` executa os quatro motores sem dependências externas adicionais.
- **Gate real:** observar a nova execução disparada pelo push final da branch e conferir status Success em todas as etapas; nenhuma API de status da conexão GitHub forneceu acesso aos logs privados do CircleCI.

## Pendências

1. Confirmar verde **no próprio CircleCI** para o commit final dessa PR, não para o `9a49d701` antigo.
2. Revisar riscos operacionais: banco persistente de cliente restaurado em ambiente segregado, infraestrutura HTTPS/proxy, monitoração, backup offsite, carga HTTP com muitos usuários reais, pentest independente e acessibilidade assistiva.
3. Não efetuar merge na `main` somente por resultados do sandbox. Revisar o último diff e os checks remotos antes.
4. Não afirmar que as funções Planora Food, cobrança real ou integrações externas estejam homologadas apenas por esta suíte do Superadmin.

## Comandos de reprodução

```bash
npm ci --no-audit --no-fund
npm test
npm run test:stress
npm run test:recovery
npm run build
npm audit --omit=dev --audit-level=high
npx playwright install --with-deps chromium firefox webkit
CI=true npm run test:e2e
CI=true npm run test:compat
```
