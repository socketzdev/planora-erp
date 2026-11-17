# Testes, cobertura e critérios de aceite

## Fechamento de Superadmin: QA e identidade por convite (17/11/2026)

A branch da PR #127 passou por uma nova revisão com as skills de React/Vercel, Apple Design e design engineering. Correção `9f8dedf`: bloqueio em produção para cadastros novos apenas pela posse do link de convite, mantendo contas existentes autenticadas; contrato `selfRegistrationAllowed` e orientação visual. Foi verificado em sandbox Node24: 55/55 testes Node presentes na cópia, build TypeScript/Vite PASS (2.096 módulos), 42/42 E2E Chromium, audit de deps produção 0 vulnerabilidades reportadas, produção 8/8, stress 7/7, recovery 4/4. Há também correção do breadcrumb de Relatórios com novo E2E. **Não extrapolar contagens da cópia parcial para o conjunto inteiro do repositório, nem confundir com CI remoto.** GitHub Actions run `44149476494` falhou em dois jobs sem etapas; CircleCI atual ainda não pôde ser verificado. Consulte [RELEASE_GATE_SUPERADMIN_2026-11-17.md](RELEASE_GATE_SUPERADMIN_2026-11-17.md). **NO-GO em produção e nenhuma operação Food implementada.**

> Nunca afirmar "tudo testado" com base na existência de arquivos. Indicar **ambiente, commit e resultados realmente executados**.

## Homologação integrada mais recente: autenticação, backup e UI (17/11/2026)

**Fonte atual:** [HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md), snapshot de código `6a0de7cd881b9719c995ceef6baff8b0385b0af3`, Vercel Sandbox Node 24.22.3, 149/149 arquivos por hash: `npm ci` 521 pacotes; **67/67 Node, 43/43 Chromium Playwright, 4/4 browsers, 8/8 produção, 7/7 stress (1.300.000 verificações determinísticas), 4/4 recovery, build TS/Vite PASS e npm audit produção sem vulnerabilidades reportadas**. Três novos testes de concorrência da autenticação foram reproduzidos como FAIL pré-fix e PASS pós-fix, sem esconder falhas nem pular testes. Relatórios anteriores abaixo são históricos. CI remoto e produção **não** homologados.

## Regressão pós-hardening do backup (17/11/2026)

Commit `eee3f04c122d22083865e4e42eded824866c058d`, Node.js 24.22.3, segundo Vercel Sandbox temporário: **4/4 backup/persistência, 4/4 recovery SQLite, 7/7 stress com 1.300.000 verificações determinísticas**. Teste novo recusa sobrescrita de backup, restore e links simbólicos. A bateria de 63 Node, 43 Chromium E2E, 4 browsers e build abaixo foi executada **antes** desta mudança isolada de backup, sem reexecução integral posterior. CI remoto na HEAD final não comprovado. Evidência detalhada em [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md).

## Snapshot final de QA da PR #127, sem Food (17/11/2026)

Veja [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md) para SHA, escopo, evidências e bloqueios. Na cópia fiel verificada por **134/134 hashes** do snapshot de código `548c02f65b4e62ea0c400d4af9cca9d1755ed8e7` passaram: **63/63 Node, 43/43 Playwright E2E Chromium, 4/4 browsers, 8/8 produção, 4/4 recovery, 7/7 stress (1,3 milhão de verificações determinísticas), build TypeScript/Vite e npm audit de produção 0 vulnerabilidades reportadas**. A seção de testes abaixo contém registros **históricos**, anteriores a esse snapshot. CI remoto da HEAD atual e produção continuam sem homologação; `main` não recebe automaticamente esses resultados.

## Atualização de homologação: 17/11/2026

A evidência mais recente da branch está em [HOMOLOGATION_SUPERADMIN_2026-11-17.md](HOMOLOGATION_SUPERADMIN_2026-11-17.md). **Esta seção substitui conclusões antigas sobre Playwright não executado no Amazon Linux.** O código foi testado novamente em Ubuntu 26.04.1 com Chromium funcional.

- `npm test`: **58/58 PASS** na cópia completa de 159 arquivos antes da inclusão das novas suítes de persistência.
- `npm run test:stress`: **1.300.000 verificações determinísticas, 7/7 testes PASS**, propriedades de UUID, validação, tenant/role e mass assignment.
- `npm run test:e2e`: **30/30 PASS** em Chromium real, API e SQLite efêmeros, incluindo verificação 320/390/768/1440 px, Escape, erros de rede e concorrência de requisições.
- `npm run build`: PASS; `npm audit --omit=dev --audit-level=high`: 0 vulnerabilidades reportadas.
- **Homologação adicional de WAL persistente em disco**, Node 24.22.3 / Ubuntu, em cópia isolada dos módulos: `node --test tests/persistence-hardening.test.mjs` **2/2 PASS** (4 processos, 240 empresas concorrentes, 241 workspaces, backup AES-GCM, restore, chaves incorretas, tampering e sobrescrita), e `node --test tests/stress/recovery-concurrency.test.mjs` **4/4 PASS** (vínculos de equipe/convites, 100 provisões entre processos, 8 processos com mesma chave). A suíte nova `tests/persistence-hardening.test.mjs` integra `npm test` através de `tests/*.test.mjs`, mas **o total ampliado de `npm test` ainda não foi reexecutado no snapshot completo após sua inclusão**.
- Benchmark administrativo com 100.000 empresas em memória: overview 55,70 ms, lista 0,24 ms, em execução única. **Não equivale a desempenho de produção.**

Os testes com disco e backups usam **dados sintéticos**, não restauram bancos de clientes reais. GitHub Actions ainda não executa nenhum step nos runners; execução no Vercel Sandbox não equivale a CI remoto verde. Segurança e infraestrutura de produção ainda exigem auditoria e recuperação operacional independentes.

### Comandos adicionais

```bash
npm run test:stress
npm run test:recovery
node --test tests/persistence-hardening.test.mjs
```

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
