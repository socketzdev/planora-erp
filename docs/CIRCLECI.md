# CircleCI gratuito: CI principal alternativo do Planora

**Situação:** configuração pronta no GitHub em `.circleci/config.yml`. Para começar a executar, o dono do repositório precisa **autorizar o vínculo GitHub ↔ CircleCI na própria conta**. Apenas com o arquivo versionado NÃO há execução ativa e não é possível declarar o pipeline aprovado.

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

## Ativação, única etapa manual obrigatória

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
7. Armazena `playwright-report/` e `test-results/` como artefatos se presentes, para diagnóstico.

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

## Quando desligar o GitHub Actions antigo

**Não desabilitar ainda:** manter `.github/workflows/auth-check.yml` intacto até a primeira execução real verde do CircleCI, e revisar quaisquer proteções de branch/status checks. Depois, com confirmação do usuário, podemos trocar o gate obrigatório para o CircleCI e reduzir/desabilitar o antigo workflow, sem dar sucesso falso.

## Critério para declarar CI do Planora migrado

- [x] Configuração CircleCI versionada no repo.
- [ ] Conta CircleCI Free criada pelo proprietário (autorização externa).
- [ ] Integração GitHub autorizada para o repo privado.
- [ ] Projeto e trigger CircleCI configurados.
- [ ] Pipeline CircleCI com steps de Node, build, audit e Playwright **executado e verde** na `main`.
- [ ] Proteções de branch/required checks revisadas sem enfraquecer segurança.
