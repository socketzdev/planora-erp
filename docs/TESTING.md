# Testes, cobertura e critérios de aceite

> Nunca afirmar "tudo testado" com base na existência de arquivos. Indicar **ambiente, commit e resultados realmente executados**.

## Comandos para validar

~~~bash
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run build
npm audit --omit=dev --audit-level=high
npx playwright install --with-deps chromium
npm run test:e2e
npm run benchmark:admin
~~~

Para `npm run test:e2e`, deixe livres **127.0.0.1:8787** e **127.0.0.1:5173**. Playwright sobe API e Vite próprios, com `NODE_ENV=test`, banco SQLite **temporário** e uma conta fictícia definida em `tests/e2e/server.mjs`. Não apontar E2E para DB real nem expor credenciais fictícias como produção.

## Famílias de testes atuais

| Arquivos | Comportamento exercitado |
|---|---|
| `tests/api.test.mjs` | login/logout, sessão, Origin, senha, MFA, rate limit, entradas inválidas |
| `tests/admin.test.mjs` | role Superadmin, empresas, paginação >100, status/audit, HTTP idempotente |
| `tests/admin-hardening.test.mjs` | replay, migração legado→v3, cronologia de auditoria, IP proxy |
| `tests/security-remediation.test.mjs` | ações sensíveis, tentativas de MFA, migrations |
| `tests/mfa.test.mjs` | vetor TOTP e proteção de segredos |
| `tests/backup.test.mjs` | SQLite WAL backup criptografado/verify/restore |
| `tests/qr.test.mjs` | encoder local de QR para `otpauth` |
| `tests/integrations.test.mjs` | download CSV, autorização, role, filtro, injeção por fórmulas e auditoria |
| `tests/tenancy.test.mjs` | empresas isoladas com usuários diferentes, owner/member, acesso horizontal, revogação, migração persistente v4 e FKs |
| `tests/team.test.mjs` | RBAC de equipe, onboarding por convite, superadmin revogado, expiração/CSRF e migração v5 |
| `tests/provisioning.test.mjs` | bootstrap v6, rollback/retry, isolamento, idempotência, migração persistente |
| `tests/companies-ui.test.mjs`, `sidebar-*.test.mjs`, `superadmin-ui.test.mjs`, `illustrations.test.mjs` | **inspeção estática da fonte/arquivos**, não prova comportamento visual |
| `tests/e2e/superadmin.spec.ts` | Chromium: cadastro/cancelamento/paginação/status/logout; mobile sem overflow; deep links/back; início de MFA via QR |
| `tests/e2e/integrations.spec.ts` | Chromium: página Integrações, download CSV e URL correta de contato WhatsApp |
| `tests/e2e/superadmin.spec.ts` (teste de Estrutura) | Modal shadcn, dados reais de empresa, configuração, vínculos 0 e mensagem correta de não provisionamento |

Testes E2E completos de **ativação TOTP, recuperação e desativação** continuam pendentes. Não contar o teste de QR como substituto.

## Validação independente da feature de Integrações (2026-11-16)

Branch `feat/integrations-whatsapp-csv-20261116`. Ambiente efêmero Vercel Sandbox Ubuntu/Node 24, repositório privado obtido pelo conector GitHub e **139/139 arquivos verificados por SHA-1 Git blob** no snapshot inicial. Uma correção no teste de BOM e duas melhorias na robustez E2E foram sincronizadas no sandbox e no GitHub durante a validação.

- `npm ci --no-audit --no-fund`: **aprovado**, 521 pacotes.
- `npm test`: **37/37** aprovados.
- `npm run build` (inclui TypeScript): **aprovado**, 2.088 módulos Vite.
- `npm audit --omit=dev --audit-level=high`: **0 vulnerabilidades** reportadas.
- `CI=true npm run test:e2e`: **5/5** aprovados no Chromium após corrigir seletores e independência entre testes.

Não foi realizada integração com contas externas, pentest, operação multitenant nem CI remoto verde. Esta evidência vale **somente para o código da feature validado no sandbox**, não é homologação de produção. Documentação geral: [INTEGRATIONS.md](INTEGRATIONS.md).

## Evidência real da migração de isolamento v4 (2026-11-16)

Branch `feat/tenant-isolation-v4-20261116` e testes em **Vercel Sandbox efêmero Ubuntu 26.04/Node 24.22.3**. Cópia obtida via GitHub privado: **143/143 arquivos com Git blob SHA-1 verificado** antes da instalação. Após corrigir as expectativas antigas de versões de migration e evitar ambiguidade acessível no botão do modal, a validação final comprovou:

| Verificação | Resultado |
|---|---|
| `npm ci --no-audit --no-fund` | **PASS**, 521 pacotes |
| `npm test` | **43/43 PASS**; inclui regressões v4 de auth, SQL, revogação e migração |
| `npm run typecheck` | **PASS** |
| `npm run build` | **PASS**, TypeScript + Vite, 2.089 módulos |
| `npm audit --omit=dev --audit-level=high` | **0 vulnerabilidades reportadas** |
| `CI=true npm run test:e2e` | **6/6 PASS** no Chromium, inclusive modal de isolamento |
| `npm run benchmark:admin` | PASS com 1k/10k/100k empresas simuladas em memória; não mede concorrência real |

**Limites:** não houve teste em banco vivo, certificação independente, tenants Food operacionais, integração de funcionários ou execução verde de CI GitHub Actions/CircleCI. Requisitos de produção continuam pendentes. Projeto da etapa: [TENANCY.md](TENANCY.md).

## Evidência conhecida em 2026-11-16

Ambiente isolado: Vercel Sandbox efêmero, Ubuntu 26.04.1, Node **24.22.3**, branch do PR #122 próxima ao commit integrado `fd9dff4`. Resultados:

| Execução | Resultado real |
|---|---|
| `npm ci --no-audit --no-fund` | **aprovado**, 521 pacotes |
| `npm run build` | **aprovado** (inclui TypeScript), 2.086 módulos Vite |
| `npm test` | **33/33 aprovados**, 0 falhas |
| `npm audit --omit=dev --audit-level=high` | **0 vulnerabilidades reportadas** |
| `npm run test:e2e` | **4/4 aprovados** Chromium, 0 falhas |

Não há registro independente de `npm run typecheck` executado **separadamente** naquela sessão (a checagem fez parte de `npm run build`). Não houve pentest, teste de domínio HTTPS, restore offsite ou homologação em dispositivos físicos.

## CI gratuito alternativo em preparação: CircleCI

O repositório contém `.circleci/config.yml`, um único job Docker Medium com imagem Playwright oficial travada na versão 1.65.1, executando `npm ci`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high` e `npm run test:e2e`. Isso **não prova uma execução**, pois a conta do CircleCI precisa ser conectada ao GitHub e o projeto habilitado pelo proprietário. Leia [CIRCLECI.md](CIRCLECI.md) para ativação, limites do plano Free e check de primeiro run. O workflow GitHub Actions antigo continua preservado até o novo CI passar de verdade.

## Problema de CI no GitHub

`.github/workflows/auth-check.yml` tem jobs de API/SQLite/build/audit e Chromium em `ubuntu-latest`. Porém runs recentes, inclusive a `main` após PR #122 (`43841908042`), falharam com `runner_id=0`, `runner_name=""`, `steps=[]` após ~3 segundos. **Nenhum teste do workflow foi executado.** Verifique permissões/actions, runners hospedados, cota e billing da conta; não burlar controles nem marcar sucesso fictício. Detalhes em [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Critérios por tipo de alteração

- **Backend/auth**: testes HTTP de sucesso/erro/role/origem/rate limit, tentativas adversariais, logs saneados.
- **Banco/schema**: DB novo e legado, integridade/FK, backup verificado e possível rollback.
- **Company CRUD**: replay idempotente com mesma chave, conflito 409, status/audit, busca e >100 registros.
- **Frontend**: unitários onde cabível, E2E desktop/mobile, foco, estados vazios/loading/erro, regressão visual real.
- **Segurança MFA**: API e Playwright end-to-end de início, QR, ativação, uso/reuso de código e recuperação, logout/relogin.
- **Dependências**: `npm ci`/build/audit e licenças.
- **Release/produção**: CI efetivamente verde no SHA, TLS/cookie/CSP, backup offsite e restore drill, alertas e revisão de segurança.

## Benchmark

`npm run benchmark:admin` gera empresas fictícias em SQLite **em memória** para 1k/10k/100k registros e mede consultas; não representa automaticamente desempenho em disco/servidor final. Registre ambiente e amostras, evite transformar um benchmark em SLA.

## Relato obrigatório de execução

Em PR e [AI_HANDOFF.md](AI_HANDOFF.md), registrar: `branch`, SHA do HEAD, Node/OS, comandos, quantidade de testes, erros e limitações, se Playwright utilizou Chromium e se CI recebeu runner. Não repetir evidência de SHA antigo como confirmação de código novo.

## Validação v6 realizada em 2026-11-17

Branch `feat/team-and-workspace-foundation-v6-20261117`, Vercel Sandbox Node 24. Os fontes de texto foram copiados do repositório privado via conector GitHub para uma cópia efêmera. A cópia não inclui o binário `public/illustrations/sidebar-highlight.webp` (o fetch de blob binário foi rejeitado), e **isso afeta um teste estático**.

| Verificação executada | Resultado verificado |
|---|---|
| `node --test` com dez famílias de testes de API, DB, auth, tenancy, team, provisioning, backup e integrações | **46/46 PASS** |
| `npm ci --no-audit --no-fund` | **PASS**, código de saída 0 |
| `npm run build` (inclui `tsc -b` + Vite) | **PASS**, 2.092 módulos transformados |
| `npm test` (suíte Node completa no snapshot) | **55/56 PASS**, 1 falha por arquivo `.webp` não materializado na cópia do sandbox, não por assert de lógica de produto |
| Playwright Chromium | **NÃO EXECUTADO** no HEAD v6: o sandbox de validação encerrou antes da execução |
| `npm audit --omit=dev --audit-level=high` | **NÃO EXECUTADO** no HEAD v6 |
| GitHub Actions / CircleCI remoto | **SEM EXECUÇÃO VERDE CONFIRMADA** |

O build aprova TypeScript e empacotamento, mas não prova que os fluxos de navegador, acessibilidade, hardware ou segurança de produção foram homologados. Antes do merge, validar a suíte inteira num clone com **binários originais** e rodar Playwright em Chromium com DB de teste. Nenhuma migração v6 foi aplicada ao banco persistente real do usuário.
