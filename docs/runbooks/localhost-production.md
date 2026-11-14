# Planora no localhost, compilado em modo de produção

**Escopo:** rodar, no computador do desenvolvedor, o frontend estático do Vite, a API NestJS com `NODE_ENV=production`, o worker de provisionamento e PostgreSQL com papéis segregados. O navegador acessa **https://localhost:8443**, com TLS terminado por Caddy em **127.0.0.1**. **Não** é publicação pública, nem certificação para restaurantes em operação.

> A aplicação não permite autenticação em `http://localhost` quando `NODE_ENV=production`. **Não desligue HTTPS nem verificação de certificado para contornar isso.**
>
> `scripts/init-local.sql` e `pnpm admin:local` são exclusivos de desenvolvimento. Nunca reutilize as senhas publicadas para `planora_dev` ou `planora_test`.

## 1. O que foi efetivamente verificado

- GitHub Actions da `main` pós-merge `dd2aad49`: [run 43570359923](https://github.com/socketzdev/planora-erp/actions/runs/43570359923), sucesso.
- A suíte automatizada existente cobre build, lint, types, frontend, backend, integração em PostgreSQL 18.6, isolamento A/B, login, MFA e testes adversariais; backup e restore são exercitados no banco sintético.
- A suite `apps/api/test/integration/localhost-production.test.mjs` acrescenta um cenário separado usando **API Node em modo produção + proxy HTTPS real com certificado efêmero + frontend compilado + login/cookie Secure/revogação + worker**. O resultado desta suíte deve ser consultado no run do HEAD; registrar o SHA exato após qualquer alteração.
- O certificado usado no CI é confiado **apenas pelo cliente de teste**, sem `NODE_TLS_REJECT_UNAUTHORIZED=0`. O proxy de CI é implementado pelo teste: **não prova configuração Caddy em um Fedora físico**.
- O preflight offline `scripts/localhost-production-preflight.mjs` verifica origem HTTPS local, separação de papéis/senhas e recusa credenciais de migração/worker na API. Ele **não** testa conexão real com PostgreSQL, impressora ou SMTP.
- **Pendente**: sessão manual em Fedora com Caddy e certificado confiado, fluxo completo de ativação de cliente via SMTP, uso de impressora real, carga mobile, backup offsite, conformidade fiscal/LGPD. Não chame isso de homologação comercial.

## 2. Requisitos

- Fedora ou Linux compatível, Node.js **24.18.0**, pnpm **11.25.0**, `psql` e `pg_restore` compatíveis com PostgreSQL 18.6, Git, OpenSSL e Caddy.
- Banco PostgreSQL 18.6 **separado e novo**: recomendado criar contêiner somente localhost via Podman; nunca apontar para um banco já usado por clientes.
- Portas locais de exemplo: **8443** (Caddy HTTPS), **3000** (API loopback), **55440** (PostgreSQL loopback). Nenhuma delas deve ser encaminhada pelo roteador ou exposta publicamente.
- Um repositório atualizado, sem pastas `dist` antigas. Não execute o servidor `vite dev` nessa configuração.

### Fedora com PostgreSQL isolado (opção Podman)

Na raiz do projeto:

```bash
install -m 600 /dev/null .env.localprod.pg
# Edite com seu editor e escreva POSTGRES_PASSWORD=<senha aleatória forte>.
# Não cole a senha aqui no chat nem em comandos rastreados pelo shell.
nano .env.localprod.pg
podman run --detach --name planora-localprod-db \
  --publish 127.0.0.1:55440:5432 \
  --env-file .env.localprod.pg \
  --volume planora_localprod_pg:/var/lib/postgresql:Z \
  docker.io/library/postgres:18.6
```

Para um PostgreSQL dedicado instalado diretamente, use uma instância nova na porta escolhida em vez do contêiner. O script abaixo **recusa** criar os papéis em um cluster que já tenha algum papel Planora ou o banco `planora_localprod`.

```bash
psql -h 127.0.0.1 -p 55440 -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -f scripts/init-localprod.sql
```

Execute-o em um **terminal interativo**: não use redirecionamento de stdin para esse script. O script cria `planora_localprod` e os papéis `planora_runtime`, `planora_identity`, `planora_control`, `planora_worker`, `planora_migration`, dois papéis de recuperação offline e `planora_backup`. Oito prompts do comando `psql` (`\password`) exigem senhas fortes **diferentes**. O papel de backup tem leitura elevada e `BYPASSRLS`, portanto sua senha deve ser guardada **fora da API**. Não execute `init-localprod.sql` novamente no mesmo cluster.

## 3. Variáveis separadas por processo

```bash
cp deploy/localhost/env.api.example .env.localprod.api
cp deploy/localhost/env.worker.example .env.localprod.worker
cp deploy/localhost/env.migrate.example .env.localprod.migrate
chmod 600 .env.localprod.api .env.localprod.worker .env.localprod.migrate
nano .env.localprod.api
nano .env.localprod.worker
nano .env.localprod.migrate
```

Substitua cada `CHANGE_ME` pela senha do papel correto. Senhas de conexão PostgreSQL na URL precisam de percent-encoding se contiverem `@`, `:`, `/`, `#` ou `%`; não altere nomes de papéis, o nome `planora_localprod` ou as origens HTTPS. Gere valores independentes de pelo menos 32 bytes para `BETTER_AUTH_SECRET` e `PLATFORM_MFA_SECRET`. Nunca copie de `planora_dev` ou de exemplos do CI.

**Fronteiras de segredo:**

| Arquivo | Dados permitidos | Nunca incluir |
|---|---|---|
| `.env.localprod.api` | runtime, identidade, controle, autenticação, MFA, chave assinadora | senha de migração, worker ou backup |
| `.env.localprod.worker` | somente worker e manutenção do outbox | senha de migração, controle ou identidade |
| `.env.localprod.migrate` | somente papel `planora_migration` | variável da API, sessão, SMTP |
| `.env.localprod.pg` | inicialização exclusiva do contêiner PostgreSQL | token da API, senhas de usuários |

O `.gitignore` ignora `.env.*` mas isso **não** impede cópias, logs, backup mal protegido ou segredos digitados em histórico de comandos.

## 4. Compilar, aplicar migrações e criar o primeiro acesso

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

Migrações usam **somente** a identidade `planora_migration`, antes da inicialização da API:

```bash
(cd apps/api && node --env-file=../../.env.localprod.migrate dist/database/migrate.js)
```

Prepare uma chave de assinatura inédita para o cadastro automático de empresas. Este comando **não imprime a chave** e grava os valores em `.env.localprod.api` (permissão `0600`), vinculando a chave ativa à tabela `platform_write_key`:

```bash
NODE_ENV=production \
PLANORA_LOCALPROD_KEY_ACK=initialize-new-localhost-company-key \
node --env-file=.env.localprod.migrate \
  scripts/setup-localprod-company-key.mjs "$PWD/.env.localprod.api"
```

Execute o bootstrap interativo **uma única vez** para criar a primeira conta administradora, exclusivamente no banco `planora_localprod`. A senha não é exibida no terminal:

```bash
(cd apps/api && NODE_ENV=production \
  PLANORA_LOCALPROD_BOOTSTRAP_ACK=bootstrap-first-admin-in-isolated-localprod \
  node --env-file=../../.env.localprod.migrate \
  dist/auth/local-production-admin-cli.js)
```

Não existe senha padrão. O comando recusa criar outra conta quando já existe algum administrador da plataforma. Depois do primeiro login, configure o autenticador TOTP e confirme o MFA do Superadmin. Não use o login para dados reais antes da operação local estar validada.

## 5. Preflight e inicialização

Antes de ligar a API, execute:

```bash
node --env-file=.env.localprod.api scripts/localhost-production-preflight.mjs
```

O JSON deve ter `"passed": true`. Avisos de SMTP/Gemini significam funcionalidades indisponíveis, não falhas de segurança ignoráveis. **Sem SMTP configurado**, convites e redefinição de senha não funcionam; o fluxo de criar responsável/ativar uma empresa para uso real pode ficar bloqueado.

Em **três terminais separados**, na raiz do projeto:

**Terminal 1: API**

```bash
(cd apps/api && node --env-file=../../.env.localprod.api dist/main.js)
```

**Terminal 2: worker**

```bash
(cd apps/api && node --env-file=../../.env.localprod.worker dist/provisioning/worker.js)
```

**Terminal 3: Caddy HTTPS + frontend estático**

```bash
sed "s#__ABSOLUTE_REPOSITORY_PATH__#$(pwd -P)#g" \
  deploy/localhost/Caddyfile.example > .localprod.Caddyfile
caddy run --config .localprod.Caddyfile --adapter caddyfile
```

O arquivo de configuração local não é segredo, mas contém o caminho do projeto. O Caddy deve escutar somente em `127.0.0.1:8443`, servir `apps/web/dist`, redirecionar `/api/*`, `/ready` e `/health` para a API e **substituir** o cabeçalho `X-Planora-Client-IP` recebido do cliente.

O Caddy cria uma CA local quando usa `tls internal`. Em um **quarto terminal**, após iniciar o Caddy, use `caddy trust` com as permissões necessárias e confirme a confiança do certificado no navegador. **Não** ignore alertas TLS, não use `curl -k` e não configure `NODE_TLS_REJECT_UNAUTHORIZED=0`.

Abra:

- **https://localhost:8443**: interface compilada;
- **https://localhost:8443/login**: autenticação;
- **https://localhost:8443/app**: painel autenticado.

## 6. Aceite local que você deve conferir no Fedora

1. `curl --fail https://localhost:8443/ready` responde `{"status":"ok"}`; `/health` responde 200.
2. A página carrega os arquivos `/assets/*.js` e `/assets/*.css` e as rotas SPA `/login`, `/app`, `/food` não retornam 404 do proxy.
3. Login da conta local funciona; os cookies têm `Secure`, `HttpOnly` e `SameSite=Lax`; sair revoga a sessão.
4. No Superadmin, TOTP/MFA funciona. Criar empresa não deve duplicar o cadastro ao clicar duas vezes. Sem SMTP, **não** conclua que todo o onboarding de clientes está habilitado.
5. Uma conta sem vínculo não pode ver empresa, filial, vendas, clientes ou caixa de outra. A API deve retornar 401/403/404, conforme o recurso.
6. Worker permanece ativo e não registra segredos; as tarefas de provisionamento não ativam automaticamente empresa incompleta.
7. Desligar o banco faz `/ready` retornar erro; religar deve recuperar conectividade sem perda de dados.
8. Testar no próprio browser em janela anônima. `vite dev`, login por HTTP ou ignorar certificado não contam como teste de produção.

Guarde evidências **sem** segredos: SHA da `main`, run do CI, versão do Node/Caddy/PostgreSQL, capturas com dados fictícios, status dos testes, data e resultado da restauração.

## 7. Backup, restauração e parada segura

A aplicação grava dados duráveis no PostgreSQL, não em `apps/web/dist`. O backend não gera backups automaticamente. Use a conta `planora_backup` em um terminal separado, com `PGPASSFILE` privado (modo `0600`), nunca com a senha exposta na linha de comando.

```bash
mkdir -p -m 700 "$HOME/planora-localprod-backups"
PGHOST=127.0.0.1 PGPORT=55440 PGDATABASE=planora_localprod \
PGUSER=planora_backup PGPASSFILE="$HOME/.pgpass-planora-localprod" \
  ./scripts/backup-planora.sh \
  "$HOME/planora-localprod-backups/planora-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Teste a restauração **em um banco novo e vazio** chamado `planora_restore_localprod`, criado pelo DBA como proprietário `planora_migration`, com os mesmos papéis esperados. Use `scripts/restore-planora.sh` com o token `PLANORA_RESTORE_ACK=restore-into-isolated-database`, `PGDATABASE=planora_restore_localprod` e as credenciais de migração. Nunca aponte a restauração para `planora_localprod` em uso. Veja [procedimentos completos de backup](README.md).

Para parar, encerre primeiro o acesso Caddy, depois a API e o worker com SIGTERM; mantenha o PostgreSQL ligado até verificar que não há transações pendentes. Parar e reiniciar `node` não apaga as tabelas. Não remova o volume `planora_localprod_pg` sem cópia restaurável e autorização explícita.

## 8. Problemas conhecidos e solução rápida

| Sintoma | Diagnóstico inicial |
|---|---|
| `passed: false` | Verifique os IDs do preflight; ele não imprime segredos. |
| API recusa iniciar | `NODE_ENV=production` exige HTTPS público **mesmo no localhost**, role de identidade, role de controle, proxy IP e segredos válidos. |
| Browser avisa certificado inseguro | Confiar na CA Caddy corretamente; nunca desabilitar validação. |
| `/ready` retorna 503 | Banco inacessível, credenciais, privilégios SQL ou migrações ausentes. |
| Tela branca/404 em `/assets` | `pnpm build` e caminho absoluto de `apps/web/dist` no Caddyfile. |
| Login entra, mas Superadmin não abre | Verificar papel inicial, configuração de TOTP/MFA e `PLATFORM_MFA_SECRET`. |
| Cadastro de empresas retorna 503/403 | Revisar `planora_control`, `PLATFORM_WRITE_KEY_ID` e `PLATFORM_WRITE_SECRET` sem imprimir valores. |
| Convite/redefinição não entrega | SMTP real ausente ou indisponível. |
| Mesas não atualizam | Consultar conexão SSE, permissões de unidade e logs do navegador/API, sem expor cookies. |
| Impressão não sai | Agente ESC/POS é outro processo local; teste físico de bobina e rede LAN é obrigatório. |

## 9. O que **não** está incluído em 'funciona no localhost'

- Não há gateway, cobrança automática, confirmação bancária, KDS, emissão fiscal automática nem aplicativo Expo nativo: registros financeiros são manuais.
- SMTP, Gemini, impressora ESC/POS e auditoria independente exigem configuração e serviços reais. O aplicativo não pode inventar a confirmação da impressora.
- O teste automatizado de HTTPS não comprova UX de todas as telas em Fedora, impressora, rede móvel ou carga real.
- **Produção local** não é **produção comercial**: para restaurantes que dependem dele, continuam exigidos backup externo/restauração, monitoramento, revisões independentes, obrigações legais e ensaios físicos.

**Resultado desejado:** build compilado + API em `NODE_ENV=production` + HTTPS válido em loopback + contas isoladas + worker funcional + banco persistente, com resultados documentados e sem usar credenciais ou dados comerciais verdadeiros.
