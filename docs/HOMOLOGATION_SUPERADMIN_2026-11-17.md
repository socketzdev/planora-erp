# Planora: homologação intensiva do Superadmin (17/11/2026)

> **Registro de execução comprovada**, não certificado de produção. Repositório privado: socketzdev/planora-erp. PR #127: https://github.com/socketzdev/planora-erp/pull/127. Branch: feat/team-and-workspace-foundation-v6-20261117. Código funcional testado até o commit 2d5364b7df6a1c73c0380745daa3f6d5c7c462c6 (documentação deste relatório posterior).

## Resumo da bateria

| Nível | Comando | Resultado |
|---|---|---|
| Instalação limpa | npm ci --no-audit --no-fund | PASS |
| Node/SQLite/API | npm test | **58/58 PASS** |
| Fuzz determinístico e propriedades | npm run test:stress | **1.300.000 verificações passaram; 7/7 testes Node; 0 falhas; 9,1 s** |
| TypeScript + frontend Vite | npm run build | PASS |
| Auditoria npm produção | npm audit --omit=dev --audit-level=high | PASS: **0 vulnerabilidades reportadas** |
| Playwright Chromium (browser + API) | npm run test:e2e -- --reporter=line | **30/30 PASS; 0 falhas; 58,4 s** |
| Consultas administrativas em SQLite | npm run benchmark:admin | PASS: 100.000 empresas sintetizadas em banco de memória |

**Ambiente:** Vercel Sandbox v4, Ubuntu 26.04.1 LTS, Node v24.22.3, 2 vCPU e 4 GB RAM. Todas as 159 entradas de arquivo do repositório no snapshot testado foram copiadas via conexão GitHub autorizada, incluindo a imagem binária sidebar-highlight.webp. Dependências instaladas do lockfile original. Chromium do Playwright instalado com dependências via apt. Nenhum banco de cliente real foi lido ou modificado.

## Distribuição auditável das 1,3 milhão de verificações

Arquivo: tests/stress/superadmin-million.test.mjs. A contagem aumenta apenas após assert.equal executar sem falha. O sétimo teste exige explicitamente checks === 1_300_000. Inputs são determinísticos, sem dependência de serviços externos.

| Família | Verificações |
|---|---:|
| Gramática UUID: padrões válidos e mutações de hex inválidas | 300.000 |
| Tentativas inválidas de telefone ao cadastrar/editar empresas | 300.000 |
| Mass assignment e chaves de idempotência malformadas | 200.000 |
| IDs malformados contra consulta de tenant, equipe, workspace e histórico | 200.000 |
| IDs UUID válidos mas de empresas inexistentes: isolamento tenant/team | 200.000 |
| Combinações reais de usuário/empresa com membership, ativação e revogação | 100.000 |
| **Total** | **1.300.000** |

**Precisão metodológica:** são 1.300.000 verificações/assertions, **não** 1.300.000 testes E2E independentes, 1.300.000 logins nem 1.300.000 usuários concorrentes. As verificações negativas validam rejeição e não escrita; não substituem fuzzing de todos os endpoints com geração ilimitada. Os 100.000 casos de isolamento usam 16 usuários/empresas com estados reais combinados repetidamente. Esses casos não estimam throughput de um servidor.

## Homologação Playwright

30 cenários distintos, sob Chromium em ambiente Ubuntu, servidor HTTP real, Vite real e banco SQLite efêmero:

- 16 novos testes via APIRequestContext: sessão obrigatória, login CSRF/Origin, tipo e validade JSON, cookies e headers, provisionamento vazio, idempotência e conflito, editor e no-op, mass assignment, status inativo, auditoria escopada, paginação inválida, isolamento de workspace, 20 chamadas simultâneas à criação idempotente, escaping literal de busca e corpo HTTP acima do limite.
- Testes anteriores: login, cadastro, listagem, ativação/desativação, saída, convites, onboarding, MFA TOTP com QR local, integrações WhatsApp/CSV, estrutura de workspace e editor/histórico.
- 6 novos cenários de interface e resiliência: overflow do documento em **320/390/768/1440px** no dashboard e na listagem; fechar modal via Escape e limpar rascunho; falha de rede na listagem limpa cache visual e mostra erro. Um erro de seletor duplicado de teste foi corrigido e a suíte **inteira** foi reexecutada com 30/30 PASS.

O browser de execução atual não é o do sandbox anterior (Amazon Linux, onde o Chromium não digitava). A execução final neste Ubuntu usa Chromium real com input funcional. Ver: tests/e2e/api-superadmin-hardening.spec.ts, tests/e2e/responsive-and-resilience.spec.ts, tests/e2e/superadmin.spec.ts, tests/e2e/team.spec.ts e tests/e2e/integrations.spec.ts.

### Desempenho administrativo, benchmark sintético local

Execução única de scripts/benchmark-admin.mjs, SQLite em memória (não HTTP, não benchmark concorrente):

| Empresas | Consulta overview | Listagem paginada (20) | Inserção sintética |
|---:|---:|---:|---:|
| 1.000 | 13,59 ms | 0,40 ms | 5,84 ms |
| 10.000 | 6,81 ms | 0,23 ms | 43,47 ms |
| 100.000 | 55,70 ms | 0,24 ms | 473,90 ms |

Esses números variam conforme máquina/cache e **não constituem SLO ou latência de produção**. Teste de carga sob múltiplos processos, disco real, rede e perfis de produção permanece pendente.

## Estado CI externo e limites

Na HEAD verificada após os testes, a PR #127 segue **aberta, draft, não integrada à main**. GitHub Actions run **44074149155**, workflow **Quality checks**, concluído com **failure**. Ambos os jobs (API/SQLite/Build e Browser E2E) retornaram **steps=[]**; nenhuma etapa de testes foi executada nesse runner. Isso requer análise de disponibilidade/permissões/cota/runner nas configurações do GitHub pelo mantenedor; não contornar os checks nem afirmar CI verde. Aprovado em sandbox **não é** aprovado por GitHub Actions.

**Não homologado aqui:** pentest adversarial independente; auditoria abrangente WCAG com tecnologia assistiva; migração e restore de **banco real** de cliente; desempenho multi-usuário/disco/rede; deploy real com HTTPS, domínio, proxy, monitoramento, retenção, offsite backups e incident response; identidade externa validada para convite de novos usuários; gateway/WhatsApp oficial, Planora Food operacional, financeiro SaaS real.

A suíte Node existente contém teste de backup WAL criptografado/restauração em SQLite de teste (tests/backup.test.mjs); isso **não equivale** ao restore drill de uma cópia de cliente. Dependências de produção sem alertas npm hoje não significam ausência de todas as vulnerabilidades.

## Como reproduzir

No clone privado autorizado, Node 24, Linux suportado pelo Playwright, com sistema isolado e sem dados reais:

1. npm ci --no-audit --no-fund
2. npm test
3. npm run test:stress
4. npm run build
5. npm audit --omit=dev --audit-level=high
6. npx playwright install --with-deps chromium
7. npm run test:e2e
8. npm run benchmark:admin

Os Playwright tests inicializam o servidor e SQLite de teste via playwright.config.ts e tests/e2e/server.mjs; não exigem login real, e não devem apontar para produção. Conservar logs/trace.zip/screenshot de qualquer falha e correlacionar com commit SHA. Se adicionar novas funcionalidades, repetir todos os comandos. Antes de merge, obter CI remoto funcional.

## Critério de aceite

**Fundação do Superadmin validada localmente pelo conjunto acima**, mas **não produção homologada** e **não integrada à main**. O próximo gate externo é CI realmente executado e verde; depois homologação de ambiente persistente de produção, segurança e recuperação. Não confundir workspace "ready" com operação de restaurante pronta.

## Complemento: persistência e recuperação com concorrência multiprocesso

Após a bateria Playwright e o benchmark, foram adicionados e **executados em sandbox separado Ubuntu / Node 24.22.3**:

| Suíte e comando | Resultado comprovado |
|---|---|
| `node --test tests/persistence-hardening.test.mjs` | **2/2 PASS** (397,9 ms), banco SQLite WAL persistente, 4 escritores independentes criando 240 empresas, total 241 empresas/workspaces, auditoria, backup AES-GCM, restore integral, integridade e FK, rejeição de chave incorreta, arquivo adulterado e overwrite |
| `node --test tests/stress/recovery-concurrency.test.mjs` | **4/4 PASS** (460,5 ms), backup com convites, equipe, auditoria e idempotência, mutação de ciphertext, 4 processos criando 100 empresas e 8 processos repetindo uma chave de cadastro |

**6/6 casos de recuperação/persistência aprovados**. Os seis são testes Node distintos; as entidades sintéticas não representam usuários reais ou benchmark de rede.

**Nota de snapshot:** o primeiro conjunto de 30 Playwright + 58 Node + 1.300.000 verificações foi realizado antes da adição de `tests/persistence-hardening.test.mjs`; o novo teste foi executado separadamente, não afirmar que o `npm test` ampliado tenha sido reexecutado na HEAD documental. Ambos os conjuntos usam fonte da mesma branch, mas em commits diferentes. `main` ainda não foi integrada.

### Limitações que persistem

- Nenhuma execução de restore em banco de cliente ou produção; apenas SQLite temporário persistido em disco e dados fictícios.
- Não foram exercitados ataques reais de rede, HA, volumes de I/O sob carga de produção ou restore de backup remoto offsite.
- O GitHub Actions ainda falha **antes** da execução dos steps. Resolver permissões/runner/billing da conta é um gate externo.
- Nenhum dos resultados acima dispensa pentest profissional e revisão operacional antes de produção.

