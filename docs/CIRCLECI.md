# CircleCI Free: CI oficial e exclusivo do Planora

> **DESCONTINUADO em 05/12/2026 por decisão do proprietário — não usar.** O CI oficial passou a ser GitHub Actions (`.github/workflows/ci.yml`, job `planora-quality`), com substituto local `npm run ci:local`. Este documento é histórico.

**Situação em 17/11/2026:** projeto CircleCI efetivamente conectado ao GitHub, acionamento por push funcionando e **pipeline `build-and-test` verde no commit `9a49d701cd` da branch de trabalho**, confirmado por captura fornecida pelo proprietário. A configuração foi posteriormente ampliada com novos cenários; o status remoto da versão ampliada **ainda precisa ser confirmado**. Isso não comprova `main` verde nem produção homologada.

A bateria estendida, testada localmente em Linux isolado com **60 testes Node, 39 Playwright E2E, 4 testes multi-browser, 1.300.000 verificações de estresse e 4 casos de recovery**, está documentada em [HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md](HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md).

## Por que CircleCI

O repositório `socketzdev/planora-erp` é privado. Os jobs da plataforma GitHub Actions "Quality checks" falharam antes de receber um runner (`runner_id=0`, `steps=[]`, cerca de 3 segundos). Isso não prova falha nos testes. Ao invés de contornar checks ou expor o repositório, usamos uma conta Free no CircleCI, com projeto privado conectado ao GitHub.

Segundo as informações oficiais consultadas em 16/11/2026:

- Plano **CircleCI Free**: **US$ 0/mês**, sem exigência de cartão e **30.000 créditos/mês** para uso privado. Até 6.000 minutos no Docker Small **se todo o consumo for computação Small**; o executor **Medium** escolhido aqui consome mais, tipicamente **10 créditos/minuto** (aproximadamente 3.000 minutos somente de compute). Uso de artefatos, rede e outros recursos pode reduzir o total.
- Quando os créditos gratuitos acabam, **builds pessoais são bloqueados até renovação no início do próximo mês**, não geram cobranças automáticas no plano Free.
- **Não mudar para Performance nem habilitar recarga automática** para este projeto sem autorização expressa de quem paga. Verificar sempre a tela Usage/Billing.

Referências:
- https://circleci.com/pricing/
- https://circleci.com/docs/guides/plans-pricing/credits/
- https://circleci.com/docs/guides/getting-started/create-project/
- https://playwright.dev/docs/ci
- https://mcr.microsoft.com/en-us/product/playwright/tags

## Ativação (histórico: conexão já realizada)

1. Acesse https://circleci.com/signup/ e selecione o **plano Free**, sem cadastrar cartão.
2. Conecte sua conta do **GitHub**; aprove a instalação/integração do CircleCI para **somente** `socketzdev/planora-erp`, se essa opção aparecer.
3. No CircleCI, vá em **Projects / Set Up a Project** e selecione o repositório privado `socketzdev/planora-erp`. Em integrações modernas GitHub App, siga o assistente **Create Project** e associe o repositório como fonte (GitHub).
4. Selecione **Use existing config** / **usar arquivo existente** e informe **`.circleci/config.yml`** na branch **`main`**. Não use o arquivo de exemplo gerado pelo assistente, pois o Planora já possui configuração completa.
5. Habilite um gatilho de **push/PR** segundo o fluxo exibido. Confira em **Pipelines** a primeira execução; se o assistente não iniciar uma, use **Trigger Pipeline**. **Não** exponha tokens no chat nem coloque GitHub PAT ou credenciais no repositório.
6. Abra o pipeline `planora-ci` → job `planora-quality`. Ele deve exibir as etapas reais abaixo. Só marque como aprovado depois de vê-las verdes.

Se o CircleCI não mostrar o repositório: revisar permissões da integração GitHub App, sua organização/usuário escolhido e acesso de admin. A interface de conexão varia entre GitHub OAuth e GitHub App.

## O que a pipeline executa

Um único job `planora-quality` no Docker **Medium** usa a imagem pública oficial `mcr.microsoft.com/playwright:v1.65.1-noble`. Ela contém Chromium e suas dependências Linux. A versão **1.65.1** foi conferida com `package-lock.json`. O mesmo job executa, nesta ordem:

1. Checkout do código e verificação da versão de Node dentro do range permitido (`>=22` e `<25`, com a exigência específica >=22.16 do package.json).
2. `npm ci --no-audit --no-fund`: instalação reprodutível do lockfile.
3. `npm test`: testes Node, HTTP, SQLite, MFA, backup e estáticos.
4. `npm run build`: TypeScript + bundle Vite.
5. `npm audit --omit=dev --audit-level=high`: auditoria de dependências de produção.
6. `npm run test:e2e`: testes Playwright/Chromium, que sobem **servidores e banco temporários**, sem banco ou segredo de produção.
7. `npm run test:stress`: 1.300.000 verificações determinísticas de segurança e isolamento, não 1,3 milhão de E2E.
8. `npm run test:recovery`: backup, escrita SQLite multiprocesso e idempotência.
9. `npm run test:compat`: smoke test em Chromium desktop, Firefox desktop, WebKit desktop e Chromium mobile.
10. Salva resultados JUnit em `test-results/` e os artefatos `playwright-report/` / `test-results/` para diagnóstico.

**Não foram adicionadas chaves de deploy, integrações externas, acesso a banco real ou permissões de escrita em produção.** Nenhum job publica site, cria empresa real ou altera a API remota.

## Estratégia para consumir menos créditos

- **Um único job** em vez de dois executores, evitando downloads e inicializações repetidas.
- Imagem com browsers já instalados, evitando rodar `playwright install --with-deps` a cada build.
- Não usar matriz, paralelismo, cron periódico ou cache de artefatos grande. Job tem só uma cópia do projeto.
- O nível **Medium** foi escolhido para memória suficiente ao Chromium. Se o primeiro pipeline verde indicar folga, pode-se testar **Small** em branch, com teste E2E obrigatório, e reduzir o custo por minuto.
- Acompanhar Usage após builds; evitar disparos inúteis por dezenas de commits pequenos quando perto da cota.
- Os artefatos em falhas são limitados pelos relatórios locais; monitorar consumo de armazenamento e remover política excessiva, se necessário.

## Como verificar o primeiro pipeline

- Job precisa ser alocado e mostrar steps `checkout`, `npm ci`, `npm test`, `npm run build`, `npm audit`, `npm run test:e2e`.
- Validar os contadores de teste, sem supor que serão sempre 33/4 em commits futuros.
- Guardar URL do run, branch, SHA, data, duração, versão do Node e resultado.
- Se a imagem Docker falhar ao iniciar, verificar tag pública (confirmada no Microsoft Artifact Registry) e plano/limites do CircleCI.
- Se Chromium falhar, conferir memória do executor, relatórios de Playwright, porta 5173/8787, `CI=true` e se o projeto usa a versão da imagem igual à do pacote.
- Um workflow **GitHub Dependabot** ter passado não significa que o workflow **Quality checks** passou.

## CI exclusivo e desativação do workflow anterior (19/11/2026)

Decisão expressa do proprietário em 19/11/2026: **usar apenas CircleCI**, sem exigir ou rodar GitHub Actions. Na PR #127, o arquivo `.github/workflows/auth-check.yml` foi removido e a configuração oficial continua em `.circleci/config.yml`. Essa remoção passa a valer em `main` somente depois do merge. Até lá, a branch principal pode continuar exibindo o workflow antigo, mas ele **não é gate de aceitação da PR #127**.

A fonte de validação remota é o workflow CircleCI **`planora-ci` / `planora-quality`**, nunca a cor de um workflow do GitHub. O push na branch deve disparar o CircleCI se o gatilho de push/PR da integração existente continuar habilitado. **Não declarar pipeline verde sem URL, SHA e etapas reais observadas.**

A conta CircleCI não está acessível por ferramenta de leitura de pipelines nesta sessão. Se o build não aparecer após o push, abrir [CircleCI Pipelines](https://app.circleci.com/pipelines) e usar o disparo manual no projeto correto, selecionando a branch da PR. Não adicionar API tokens ao repositório, chats ou logs.

**Configuração do gate do merge:** em Settings → Branches/rulesets do GitHub, quando aplicável, exigir o status real publicado pelo CircleCI (`planora-quality` ou o nome literal exibido), e remover qualquer required check antigo do workflow descontinuado. Não inventar nomes de status nem contornar revisões.

## Critério para declarar CI do Planora migrado

- [x] Configuração CircleCI versionada no repo.
- [x] Conta CircleCI criada e projeto acessível pelo proprietário (confirmado por captura).
- [x] GitHub conectado ao repositório privado: pipeline acionado por push na branch da PR.
- [x] Projeto e trigger configurados: execução verde no commit `9a49d701cd`.
- [x] Primeira execução real CircleCI aprovada na **branch da PR** (`9a49d701cd`, evidência do proprietário).
- [ ] Confirmar execução **verde da suíte ampliada no CircleCI na HEAD final** e depois na `main` após merge revisado.
- [ ] Proteções de branch/required checks ajustadas para exigir o job real `planora-quality` do CircleCI, sem checks antigos e sem enfraquecer segurança.

## Gate verificável por SHA exato (19/11/2026)

O novo comando npm run ci:verify-remote -- COMMIT_SHA_COMPLETO faz somente
leituras na API v2: lista pipelines do projeto na branch configurada, procura
o SHA solicitado, verifica que o workflow planora-ci e o job planora-quality
terminaram com status success. Falha com exit code não zero se não houver
evidência ou se algum passo não estiver aprovado. Nunca dispara novo pipeline.

No ambiente privado do operador, definir CIRCLECI_TOKEN (token pessoal
de leitura, não no Git), CIRCLECI_PROJECT_SLUG (slug exato mostrado no
CircleCI, pode variar entre GitHub OAuth e GitHub App) e CIRCLECI_BRANCH.
Executar com o SHA completo do HEAD da PR. Nunca colar chaves em chats,
repositórios ou logs. O script usa somente testes simulados nesta sessão:
não foi fornecida autenticação CircleCI para comprovar o run externo.
