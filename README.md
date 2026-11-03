# Planora — base do ERP e Superadmin

Monorepo com React/Vite, API NestJS, PostgreSQL e Drizzle. O console interno oferece autenticação, verificação em duas etapas, diretório e cadastro inicial de empresas pendentes e um catálogo de ecossistemas, segmentos e módulos planejados. Há uma base inicial de leitura para tenants, empresas e unidades; provisionamento, convites vinculados a empresas, cobrança, fiscal e operações de negócio ainda não estão implementados. Esta base não está pronta para produção.

## Preparação local

Requisitos: Linux, Node 24.18.0, pnpm 11.25.0 e PostgreSQL 18.6. Em uma instância PostgreSQL **nova e isolada**, `psql -v ON_ERROR_STOP=1 -U postgres -f scripts/init-local.sql` cria usuários e bancos de desenvolvimento e teste. O script não é para bancos existentes ou produção; suas senhas são exemplos públicos locais.

Se o comando `pnpm` não existir no seu terminal, você pode instalá-lo para seu usuário, sem `sudo`, com `npm install --global --prefix "$HOME/.local" pnpm@11.25.0`. Garanta que `$HOME/.local/bin` esteja no `PATH` do seu shell; em seguida, confira com `pnpm --version`.

Alternativa com Podman: `./scripts/local-db.sh` cria uma instância exclusiva na porta 55439. Ele não substitui um container existente. Para iniciar e parar depois: `podman start planora-local-postgres` e `podman stop planora-local-postgres`.

Na raiz do projeto:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
export TEST_DATABASE_URL='postgresql://planora_runtime:local_runtime_only@127.0.0.1:55439/planora_test'
export TEST_MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_test'
export TEST_PLATFORM_CONTROL_DATABASE_URL='postgresql://planora_control:local_control_only@127.0.0.1:55439/planora_test'
pnpm test:integration
```

Os testes aceitam exclusivamente o banco local `planora_test` e não o recriam. A migração usa credencial distinta da aplicação. Para o banco de desenvolvimento:

```bash
export MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_dev'
pnpm --filter @planora/api db:migrate
```

A API precisa de `DATABASE_URL`, `PORT`, `BETTER_AUTH_URL`, `WEB_ORIGIN`, `BETTER_AUTH_SECRET` e `PLATFORM_MFA_SECRET`. Os dois últimos devem ser valores aleatórios, independentes e com pelo menos 32 bytes; mantenha-os fora do Git e dos logs. O arquivo ignorado `.env.local` pode ser usado em desenvolvimento com `node --env-file=../../.env.local dist/main.js` a partir de `apps/api`. Por exemplo, a interface local usa `WEB_ORIGIN=http://127.0.0.1:4177`, a API usa `BETTER_AUTH_URL=http://127.0.0.1:3000` e a interface é iniciada com `pnpm --filter @planora/web dev --port 4177 --strictPort`. Os dois endereços devem ter o mesmo hostname. A API escuta apenas em `127.0.0.1`.

Para habilitar o diretório de empresas, configure também `PLATFORM_CONTROL_DATABASE_URL`, por exemplo `postgresql://planora_control:local_control_only@127.0.0.1:55439/planora_dev` exclusivamente nessa instância local de exemplo. A credencial deve apontar ao mesmo servidor, banco e opções da URL de runtime; sem ela, o diretório retorna serviço indisponível. O papel `planora_control` é separado: não deve ter acesso direto a tabelas ou colunas, poder criar objetos no schema público, ser membro do runtime ou do papel de migração, nem ter privilégios elevados. As funções de consulta falham fechadas quando essa separação é quebrada.

O cadastro de empresas também exige uma chave de assinatura distinta da credencial de banco. **Somente para o `planora_dev` local**, após aplicar as migrações e criar `.env.local` com permissão `600`, execute o comando abaixo. Ele grava `PLATFORM_WRITE_KEY_ID` e `PLATFORM_WRITE_SECRET` no arquivo ignorado e cadastra a chave no banco sem exibir seus valores. Se já existir configuração, não a substitui nem reativa uma chave revogada. Reinicie a API depois de configurar.

```bash
NODE_ENV=development MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_dev' node apps/api/scripts/setup-local-company-key.mjs
```

Esta rotina não configura produção. A chave deve ser gerada aleatoriamente, provisionada por um operador autorizado e protegida separadamente em qualquer outra implantação. Restringir logs de parâmetros no PostgreSQL faz parte da configuração operacional, pois os dados cadastrais passam pelo banco. A aplicação não registra o conteúdo das requisições. A migração requer a extensão confiável `pgcrypto` disponível no schema `public`.

Em um container local criado antes dessa credencial existir, confira primeiro se o papel já existe. Se não existir, crie-o e conceda apenas acesso ao schema nos dois bancos locais, usando o administrador **desse container de desenvolvimento**:

```bash
podman exec -i planora-local-postgres psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE planora_control LOGIN PASSWORD 'local_control_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE planora_control SET statement_timeout = '5s';
ALTER ROLE planora_control SET idle_in_transaction_session_timeout = '5s';
\connect planora_dev
GRANT USAGE ON SCHEMA public TO planora_control;
\connect planora_test
GRANT USAGE ON SCHEMA public TO planora_control;
SQL
```

Não existe superadministrador automático nem fluxo de concessão auditável para produção. Para criar a primeira conta **somente no banco local de desenvolvimento**, execute o comando abaixo em um terminal interativo; informe nome, e-mail e uma senha própria quando solicitado. A senha não aparece na tela, exige de 12 a 128 caracteres com letras e números, e sequências Unicode compostas não suportadas são recusadas com aviso. O comando não altera uma conta existente. No primeiro login será necessário configurar um aplicativo autenticador. A recuperação do segundo fator ainda não está disponível.

```bash
NODE_ENV=development MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_dev' pnpm --filter @planora/api admin:local
```

Se a API já foi compilada, o comando também pode ser executado sem pnpm, substituindo a última parte por `node apps/api/dist/auth/local-admin-cli.js`.

Convites e recuperação de senha dependem de SMTP configurado. O login Google depende de credenciais reais configuradas. Não use contas ou credenciais de teste em produção.

## Segurança de rede

Em produção, autenticação exige HTTPS e `PLANORA_TRUSTED_PROXY_IP` com o endereço IP exato do proxy que se conecta à API. O proxy deve **substituir**, nunca repassar do cliente, o cabeçalho `X-Planora-Client-IP` pelo endereço real do cliente; a API não aceita uma lista de endereços nesse cabeçalho. Restringir o acesso direto à API ao proxy é parte obrigatória dessa configuração. Sem cabeçalho válido vindo do proxy configurado, a autenticação falha fechada. Os cookies são `Secure` quando as origens são HTTPS; as requisições de autenticação têm limite de 16 KiB e dez segundos de leitura.

Exemplo para um Nginx na mesma máquina, com TLS configurado no servidor e sem outro proxy à frente:

```nginx
location /api/ {
    proxy_set_header Host $host;
    proxy_set_header X-Planora-Client-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_pass http://127.0.0.1:3000;
}
```

Nesse exemplo, `PLANORA_TRUSTED_PROXY_IP=127.0.0.1` e `BETTER_AUTH_URL`/`WEB_ORIGIN` usam o mesmo hostname público HTTPS. Se houver CDN ou outro proxy anterior, sua identidade e a política de IP real devem ser configuradas e testadas explicitamente; não confie cegamente em cabeçalhos do cliente. O proxy de desenvolvimento Vite também sobrescreve esse cabeçalho.

O runtime consulta papéis e permissões, mas não pode concedê-los nem alterar o catálogo. Permissões independentes controlam a visão geral, o catálogo, o diretório, a consulta detalhada, o cadastro e a edição de empresas e a consulta aos papéis internos em `/app/seguranca`; o papel Root de recuperação não recebe acesso cotidiano. Alterações de papel ou política invalidam provas MFA anteriores. O registro técnico dessas alterações identifica a conexão de banco, não o operador humano. A credencial de runtime ainda possui acesso de escrita a tabelas de identidade e sessão do Better Auth: comprometimento dessa credencial ou uma injeção SQL na aplicação pode comprometer a identidade e permitir uma prova administrativa válida. A assinatura adicional protege a escrita contra o uso isolado da credencial de controle, não contra comprometimento da identidade, da chave de assinatura ou do processo da API. Os registros de leitura e escrita são gravados na mesma transação e podem ser alterados pelo proprietário do banco; não são uma auditoria independente ou imutável. A segregação de identidade, sessão interna, concessões com identificação humana e armazenamento independente de auditoria deve ser concluída antes de produção.

## Contexto inicial de clientes

As rotas autenticadas `GET /api/tenant-contexts`, `GET /api/tenant-contexts/:tenantId` e `GET /api/tenant-contexts/:tenantId/companies/:companyId/branches` retornam apenas vínculos ativos e os escopos de empresa e unidade associados à sessão. A lista de tenants usa `cursor`, a de empresas usa `companyCursor` e a de unidades usa `cursor`; os campos `nextCursor`, `nextCompanyCursor` e `nextBranchCursor` indicam continuação. Identificadores informados na URL selecionam o contexto, mas não concedem acesso. Não há interface ou operação de cadastro e concessão para esses dados.

As tabelas privadas usam RLS e o runtime tem apenas leitura. A API configura usuário e tenant localmente na transação, valida o papel de banco e falha fechada durante alterações incompatíveis no esquema. A RLS é uma defesa adicional contra filtros ausentes; como o runtime pode definir as variáveis de contexto, ela **não** protege contra SQL arbitrário ou comprometimento da credencial. A cobertura atual limita-se a essas leituras e não comprova isolamento de arquivos, filas, relatórios ou futuras operações de escrita.

Consulte a [especificação Superadmin](docs/specs/superadmin-enterprise.md), a [especificação mestre](PLANORA_MASTER_SPEC.md) e o [estado de implementação](docs/progress/STATE.md).

A migração `0012_user_email_case_insensitive` recusa e-mails duplicados que diferem apenas em maiúsculas/minúsculas. Em um banco com dados antigos, revise e resolva duplicatas antes de aplicá-la; ela não apaga nem altera contas.

Para identificar conflitos antes da migração, consulte o banco com uma conta autorizada:

```sql
SELECT lower(email) AS email_normalizado, count(*) AS contas
FROM public."user"
GROUP BY lower(email)
HAVING count(*) > 1;
```

A resolução das duplicatas deve ser feita manualmente após identificar as contas; não há escolha automática de qual manter. Se a migração falhar, nenhuma dessas contas é apagada.

O cadastro de empresas exige navegador em contexto seguro com Web Locks e armazenamento disponíveis. Uma referência opaca da tentativa permite consultar ou cancelar um resultado não confirmado, inclusive após fechar a aba; não guarda os campos cadastrados. São mantidos até 100 comprovantes por operador neste navegador. Limpeza do armazenamento, outro dispositivo, outro operador ou alterações nos dados podem impedir a identificação de uma tentativa antiga sem CPF/CNPJ. A recuperação durável entre dispositivos continua pendente.
