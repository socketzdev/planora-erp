# Planora — ERP SaaS em desenvolvimento

## 🖥️ Executar localmente em modo de produção (sem hospedagem)

O Planora pode rodar em **localhost com frontend compilado, API Node em `NODE_ENV=production`, PostgreSQL dedicado e HTTPS local**. Isso não é publicação comercial e não exige adquirir domínio ou servidor.

Consulte o [manual completo de produção local no Fedora/Linux](docs/runbooks/localhost-production.md) para inicialização do banco `planora_localprod`, três arquivos privados de ambiente, migrações, primeiro Superadmin, Caddy HTTPS, worker, preflight de segurança e backup/restauração. **Não use `vite dev`, `scripts/init-local.sql` nem credenciais de teste nessa configuração.**



Monorepo com React/Vite, API NestJS/Express, PostgreSQL e migrações Drizzle/SQL. O console Superadmin oferece login, MFA TOTP, gestão inicial de empresas e responsáveis, sessões administrativas e catálogo de segmentos planejados. O Planora Food possui mesas, comandas, cozinha, produtos, clientes, estoque com ajustes manuais e fichas técnicas para baixas por venda, registro manual de pagamentos, financeiro e relatórios básicos. A arquitetura usa escopos de empresa/unidade e políticas RLS no PostgreSQL.

**Planora AI:** chat contextual via Gemini (se configurado) em **Planora Food e Superadmin** com dados restritos por papel, empresa, unidade e MFA, **somente leitura**, sem operação automática. Saiba como configurar em [docs/ai](docs/ai/README.md).

**Estado:** projeto em desenvolvimento, **não homologado para produção**. O PDV de balcão e contratos comerciais manuais já existem. **Decisão: sem Asaas, gateway ou processamento de cobranças externas.** Pix/cartão/dinheiro são registros de recebimento feitos pelo operador. Homologação de delivery no mundo real, emissão fiscal, inventário avançado, custos, reposição após cancelamentos, impressão física homologada, provisionamento completo e procedimentos de produção permanecem pendentes. A nova fila de comandas mantém trabalhos no PostgreSQL até a conferência humana do papel. O fechamento igualitário dividido por até 30 pessoas permite combinar meios de recebimento manuais, registrando todos os valores de forma atômica. Divisão por itens com cálculo proporcional da taxa já está disponível no backend e no painel do caixa, atribuindo cada linha inteira a uma pessoa; recebimentos parciais em momentos diferentes ainda não são suportados; este recurso não processa dinheiro, Pix nem cartão. Veja [escopo financeiro](docs/product/manual-finance.md).

## Planora Food: mesas em tempo real e mobile

O painel de **Mesas** recebe invalidações SSE autenticadas por tenant/empresa/filial e reconsulta snapshots REST autorizados. Há reconexão com backoff, atualização ao voltar à aba e revisão de segurança periódica. Sem rede, a interface informa o problema, **não aceita vendas offline** e não presume que um pedido foi enviado. Esse fluxo web responsivo não é um aplicativo nativo Expo. Consulte [o runbook SSE](docs/runbooks/food-realtime-sse.md). A operação real em iOS/Safari, redes móveis e proxy exige homologação.

## Despacho automático ESC/POS no caixa

O terminal de impressão automática reserva cada comanda de modo exclusivo no PostgreSQL e a envia ao agente local ESC/POS enquanto uma aba autenticada está visível. Falhas geram estado incerto, sem retry silencioso; reimpressão exige justificativa e conferência do papel. **Não é serviço headless nem prova de impressão física**. Veja [runbook de despacho térmico](docs/runbooks/food-auto-print-dispatch.md).

## Food: pagamentos por parcelas com estorno manual

O operador pode receber valores em momentos diferentes e liberar a mesa **somente depois da quitação completa**. As parcelas têm chaves de idempotência, histórico auditável e estorno manual com justificativa e impacto no caixa físico. Não há devolução automática de Pix/cartão nem cancelamento de venda já quitada. Consulte [o manual do caixa parcelado](docs/runbooks/food-partial-payments.md).

## Food Reservas: agenda interna

O módulo **Reservas** oferece agendamento de mesas por unidade, validação de capacidade, prevenção transacional de horários sobrepostos, remarcação, cancelamento e registro de atendimento. Dados pessoais ficam disponíveis somente ao gestor autorizado, com auditoria e RLS. **Não** integra busca pública, sinal, presença ou bloqueio automático de sessão de mesa. Leia o [runbook de reservas Food](docs/runbooks/food-reservations.md).

## Food Financeiro: caixa por turno

O módulo **Financeiro → Caixa por turno** permite abertura com troco inicial, suprimento, sangria e fechamento com conferência de dinheiro físico. O PostgreSQL associa a um turno aberto os recebimentos manuais **em espécie** das mesas, parcelas em dinheiro, balcão e entregas. Vendas fora do turno não são incluídas retroativamente, e Pix/cartões não são tratados como dinheiro em caixa. Veja [runbook de caixa por turno](docs/runbooks/food-cash-shifts.md).

## Food Estoque: fichas técnicas e baixas automáticas

A aba **Estoque → Fichas técnicas** vincula produtos a insumos da mesma unidade. Novos pedidos enviados à produção, vendas de balcão e pedidos de entrega aplicam baixas **atômicas** no PostgreSQL; estoque insuficiente impede o registro completo da operação. Produtos sem receita não geram baixa. Cancelamento após envio exige ajuste manual baseado em conferência física; não há reposição presumida. Veja o [runbook de fichas técnicas](docs/runbooks/food-stock-recipes.md) para limites e testes necessários.

## Food Delivery e impressão térmica (piloto)

A seção **Entregas** permite cadastrar pedidos com preço de produto fixado no servidor, avançar etapas (recebido → preparo → pronto → saiu → entregue) e registrar um **recebimento manual** depois da entrega. Pedidos abertos não entram no faturamento. Não há integração com motoboy, cálculo de frete, gateway ou nota fiscal.

Para comandas de rede ESC/POS (58/80 mm), há um agente opcional, acionado a partir do navegador autenticado no computador do caixa. Ele não confirma a impressão física e exige conferência humana. Instruções de instalação, segurança e falhas: [runbook da impressora térmica](docs/runbooks/thermal-printer.md).

## Documentação e estado do projeto

- [Guia da documentação](docs/README.md) — por onde começar, o que está ativo e o que é histórico.
- [Planora AI · Gemini Command Center](docs/ai/README.md) — central de inteligência contextual com chave exclusivamente no backend, consentimento, escopo por unidade e cotas persistentes.
- [Estado implementado](docs/progress/STATE.md) e [backlog](docs/progress/BACKLOG.md) — evidências e próximos trabalhos; entradas antigas são histórico.
- [Arquitetura atual](docs/architecture/overview.md), [riscos](docs/progress/RISKS.md) e [runbooks](docs/runbooks/README.md).
- [Especificação mestre](PLANORA_MASTER_SPEC.md) — visão e requisitos, **não** prova de funcionalidade entregue.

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
export TEST_IDENTITY_DATABASE_URL='postgresql://planora_identity:local_identity_only@127.0.0.1:55439/planora_test'
export IDENTITY_DATABASE_URL='postgresql://planora_identity:local_identity_only@127.0.0.1:55439/planora_dev'
export TEST_MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_test'
export TEST_PLATFORM_CONTROL_DATABASE_URL='postgresql://planora_control:local_control_only@127.0.0.1:55439/planora_test'
export TEST_PROVISION_DATABASE_URL='postgresql://planora_worker:local_worker_only@127.0.0.1:55439/planora_test'
pnpm test:integration
```

Os testes aceitam exclusivamente o banco local `planora_test` e não o recriam. A migração usa credencial distinta da aplicação. Para o banco de desenvolvimento:

```bash
export MIGRATION_DATABASE_URL='postgresql://planora_migration:local_migration_only@127.0.0.1:55439/planora_dev'
pnpm --filter @planora/api db:migrate
```

A API precisa de **`DATABASE_URL` e `IDENTITY_DATABASE_URL` em papéis PostgreSQL diferentes** (`planora_runtime` e `planora_identity`, respectivamente), `PORT`, `BETTER_AUTH_URL`, `WEB_ORIGIN`, `BETTER_AUTH_SECRET` e `PLATFORM_MFA_SECRET`. Os dois últimos devem ser valores aleatórios, independentes e com pelo menos 32 bytes; mantenha-os fora do Git e dos logs. O arquivo ignorado `.env.local` pode ser usado em desenvolvimento com `node --env-file=../../.env.local dist/main.js` a partir de `apps/api`. Por exemplo, a interface local usa `WEB_ORIGIN=http://127.0.0.1:4177`, a API usa `BETTER_AUTH_URL=http://127.0.0.1:3000` e a interface é iniciada com `pnpm --filter @planora/web dev --port 4177 --strictPort`. Os dois endereços devem ter o mesmo hostname. A API escuta apenas em `127.0.0.1`.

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

O login por senha aplica um limite adicional por identificador normalizado: até dez tentativas, inclusive as bem-sucedidas, em uma janela de quinze minutos. O banco recebe apenas uma referência HMAC, e a contagem é atômica entre processos; se o limite estiver indisponível, o login falha fechado. O bloqueio é temporário, mas tentativas dirigidas a um endereço conhecido podem impedir seu uso durante a janela. Há também limitação por IP na biblioteca; proteção de rede e monitoramento precisam ser configurados na implantação real. A troca do segredo de autenticação altera as referências usadas pelo limite.

No console, **Minhas sessões** lista os acessos da própria conta e permite encerrá-los individualmente. O encerramento exige a permissão `platform.sessions.manage`, uma prova MFA válida e uma confirmação assinada; o banco revalida as concessões e a validade da prova antes de remover a sessão e registrar a ação. O registro permanece no mesmo banco e não constitui auditoria independente. A interface usa o identificador da sessão, sem receber o token interno. As respostas das rotas de sessão e login usadas pela interface não incluem esse token; chamadas que fornecem um objeto `Request` ao Better Auth também recebem a saída filtrada. As rotas HTTP de obtenção e renovação direta de tokens de provedores estão indisponíveis, pois a interface não precisa dessas credenciais.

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

Para administradores, essas três consultas também exigem a confirmação MFA do console; sessão, concessão e fator são revalidados durante a transação. Após a atualização do cookie de confirmação, o administrador deve confirmar o autenticador novamente. A fronteira usa bloqueios de curta duração e pode recusar uma alteração administrativa ou consulta concorrente; nesse caso a operação deve ser repetida. O callback Google real ainda não foi testado.

As tabelas de contexto usam RLS e o runtime tem apenas leitura nelas. A API configura usuário e tenant localmente na transação, valida o papel de banco e falha fechada durante alterações incompatíveis no esquema. A RLS é uma defesa adicional contra filtros ausentes; como o runtime pode definir as variáveis de contexto, ela **não** protege contra SQL arbitrário ou comprometimento da credencial. A cobertura atual não comprova isolamento de arquivos, filas, relatórios ou futuras operações de escrita.

## Vínculo do responsável

O detalhe da empresa em `/app/empresas/:tenantId/:companyId` permite indicar a pessoa responsável, com permissão própria `platform.companies.owner` (concedida apenas ao papel `platform_admin`), MFA por sessão, origem verificada e prova assinada conferida transacionalmente no banco. A indicação resolve o e-mail para uma conta existente: sem conta, a resposta é `USER_NOT_FOUND` e o operador é orientado a criar a conta antes — a entrega de convite por e-mail depende de SMTP real, que não está configurado.

A pessoa indicada é a única que confirma o vínculo, em `/vincular`, com a própria sessão. O aceite cria a associação de membro, os escopos de empresa e de todas as unidades existentes, conclui a etapa `owner` da fila de preparação e registra a trilha; o espaço permanece pendente até o provisionamento concluir e a empresa ser ativada. Indicação, aceite, recusa e revogação são idempotentes e auditados; revogar um vínculo aceito encerra o acesso da pessoa e devolve a etapa `owner` para aguardando. Consulte [ADR 005](docs/architecture/adr/005-owner-link.md).

## Mesas do Planora Food

A área autenticada em `/food` mostra apenas empresas ativas de alimentação vinculadas à conta. A tela consulta as mesas de cada unidade autorizada e permite acrescentar mesas quando a conta possui a permissão específica naquela unidade. A API valida origem, sessão, escopos, segmento e permissão; a chave de idempotência evita repetir um cadastro após resposta perdida. O vínculo do responsável está implementado (ver [Vínculo do responsável](#vínculo-do-responsável)); a concessão da permissão de mesas continua manual e a ativação da empresa ainda depende das etapas de plano e provisionamento. As migrações devem ser aplicadas antes de iniciar a API atualizada.

O cardápio autenticado também lista e cadastra produtos por unidade, com nome, descrição, categoria e preço em centavos. Sua permissão de gerenciamento é independente da permissão de mesas. Ao mudar ou perder o acesso a uma unidade, a interface descarta o formulário e os dados do contexto anterior. Edição, exclusão, estoque, pedidos e pagamentos ainda não são operações reais desta tela; a prévia continua identificada como fictícia.

O cadastro não determina ocupação: comandas e pedidos reais ainda não estão integrados; a interface informa isso explicitamente e não cria registros de venda.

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

## Fila inicial de preparação

A migração requer o papel separado `planora_worker` antes de ser aplicada. Em uma instalação local existente, um administrador do banco deve verificar se esse papel já existe e, somente se estiver ausente, criá-lo com login, senha local própria, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, limites de tempo para consultas e transações ociosas e apenas `USAGE` no schema `public` dos bancos necessários. O papel não deve possuir acesso direto a tabelas ou colunas, criar objetos, receber privilégios elevados ou participar de outros papéis. As migrações concedem somente a execução das funções específicas da fila. Não altere credenciais ou permissões de um papel existente sem avaliá-las; `scripts/init-local.sql` destina-se apenas a instâncias novas e isoladas.

Depois de aplicar as migrações, execute o trabalhador em um processo separado. O exemplo abaixo usa somente a instância local criada pelo script de inicialização:

```bash
PROVISION_DATABASE_URL='postgresql://planora_worker:local_worker_only@127.0.0.1:55439/planora_dev' pnpm --filter @planora/api provision:worker
```

Para outra implantação, mantenha a credencial fora do repositório e use configuração apropriada para o ambiente. `PROVISION_WORKER_INTERVAL_MS` é opcional e aceita valores entre 250 e 60000. O trabalhador encerra se a credencial for inválida ou se o papel receber privilégios indevidos. Ele confere somente a estrutura inicial e mantém a empresa pendente enquanto responsável e plano não estiverem disponíveis. A tela mostra as etapas registradas e permite a um operador autorizado tentar novamente uma tarefa com falha; não há ativação automática nesta etapa.

A retomada usa uma referência por operador e empresa, coordenada entre abas deste navegador, para recuperar uma resposta perdida. Ela exige armazenamento e Web Locks disponíveis em contexto seguro. Uma solicitação confirmada deixa um comprovante local e pede decisão explícita antes de iniciar outra. Os comprovantes são limitados aos 100 mais recentes por operador; a limpeza do armazenamento, outro navegador ou outro operador podem impedir essa recuperação.

O cadastro de empresas exige navegador em contexto seguro com Web Locks e armazenamento disponíveis. Uma referência opaca da tentativa permite consultar ou cancelar um resultado não confirmado, inclusive após fechar a aba; não guarda os campos cadastrados. São mantidos até 100 comprovantes por operador neste navegador. Limpeza do armazenamento, outro dispositivo, outro operador ou alterações nos dados podem impedir a identificação de uma tentativa antiga sem CPF/CNPJ. A recuperação durável entre dispositivos continua pendente.
