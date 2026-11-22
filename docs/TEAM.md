## Novo cargo operacional: courier (Food, 21/11/2026)

A migração SQLite v18 preserva os vínculos e convites anteriores e adiciona `courier` às permissões tenant e aos convites. O proprietário e a gerência podem convidar/gerenciar entregadores como os demais funcionários. Um entregador autenticado acessa somente `GET /api/tenants/:id/food/deliveries` com registros atribuídos a seu ID e só pode confirmar entrega já despachada; não acessa cardápio administrativo, comandas por mesa, outras entregas, impressoras ou Superadmin. Contas legadas `viewer` continuam sem acesso Food. Consulte `FOOD_ARCHITECTURE_2026-11-21.md`.

## Controle de assentos conforme o plano (21/11/2026)

Quando a empresa tem assinatura registrada, os convites por tenant observam o `max_users` da **versão contratada** do plano (Core, Pro ou Prime). A API impede a emissão de novos convites se os assentos já estiverem ocupados e, obrigatoriamente, reconta `company_memberships` **dentro da transação de aceite**. O aceite excedente retorna `409 LICENSE_USER_LIMIT`, sem criar uma conta órfã ou consumir o token; o convite pode ser aceito após liberar um assento. Membros existentes não são excluídos automaticamente quando o plano é reduzido. Empresas legadas sem assinatura continuam com o fluxo anterior até um contrato ser atribuído. Convites pendentes não reservam assentos; o aceite é a checagem autoritativa. O limite de usuários não representa a implementação futura de terminais e filiais.

## Convites globais de administradores v12

O fluxo `/api/admin/team/invitations` pertence somente à **equipe administrativa global** e é independente dos convites de membros por empresa neste documento. Proprietário da plataforma pode convidar alguém com conta já criada ou cadastrar uma conta nova após validação via WhatsApp Meta; o convite é de 48 horas, uso único e revogável. Veja [PLATFORM_ADMIN_INVITATIONS.md](PLATFORM_ADMIN_INVITATIONS.md). Não confundir os cargos `owner|admin|viewer` da plataforma com os cargos de funcionários de empresas.

---

## Duas equipes diferentes no Planora (branch v11)

**Equipe administrativa da plataforma** (`users.role='superadmin'` + `users.platform_role=owner|admin|viewer`) controla o Superadmin e é gerenciada em **Organização → Equipe administrativa**, não na gestão de funcionários de empresa. Sua API é `/api/admin/team`, possui auditoria de plataforma, confirmação de senha + MFA e proteção do último owner. Consultar [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md). O restante deste documento trata de **vínculos por empresa**, com cargos `owner|manager|waiter|cashier|viewer`, e não pode conferir acesso à administração global.

---

## Retenção técnica automática de convites (17/11/2026)

A partir desta revisão, `pruneExpiredInvitations(db, now)` elimina convites cuja expiração ocorreu **há 30 dias ou mais**. A limpeza é chamada tanto na rotina periódica/oportunista `pruneOldData` (requisições de autenticação) quanto antes da criação de novos convites autorizados. Convites ativos e expirados há menos de 30 dias permanecem; auditoria `tenant_audit` **não é apagada**. Regressões `tests/invitation-retention.test.mjs` cobrem o limite, preservação e oportunidades de purga. Isso é somente uma política técnica para dados transitórios, **não substitui aprovação da política LGPD/retention para os demais dados**.

# Equipes e permissões por empresa · Migração SQLite v5

> Implementação do item 2 da Fundação Multiempresa. **Há autenticação, cadastro e gestão efetiva de funcionários por empresa, mas ainda não há PDV, pedidos, mesas nem provisionamento Food.** O banco é SQLite único, com isolamento lógico na API, não bancos físicos separados.

## Diagnóstico anterior

A v4 possuía somente `company_memberships.permission=owner|member` e as permissões privadas para ler/alterar `company_settings`. Não havia interface para associar usuários, onboarding, gestor de equipe, cargos granulares, convite nem fluxo de entrada para usuários `role=user` (aparecia apenas um aviso de falta de acesso ao Superadmin). O requisito deste item é criar e revogar acesso **de verdade**, preservando a separação entre **superadmin da plataforma** e **equipe do restaurante**.

## O que foi implementado

- `company_memberships` ganhou `tenant_role` aditivo com CHECK `owner|manager|waiter|cashier|viewer`. A coluna `permission` v4 foi mantida para compatibilidade (`owner` para proprietário, `member` para demais); toda API v5 expõe `role` efetivo. Membros v4 `member` tornam-se `viewer` **sem promoção automática**; antigos proprietários mantêm cargo `owner`.
- `company_invitations` guarda somente **SHA-256 do token aleatório de 256 bits**, e-mail normalizado, cargo desejado, autor, expiração (48 horas), revogação/consumo. A tabela protege relações por FKs e tem índices por empresa/e-mail. Nunca guarda token em claro.
- `server/team.mjs` implementa checagem de papel, lista de membros/convites, criação/reemissão/expiração/revogação de convites, aceitação atômica, criação de usuário por senha forte via scrypt, troca/revogação de cargo, auditoria `tenant_audit`, proteção do último proprietário **ativo** e proteção contra autoalteração do próprio vínculo.
- `server/tenancy.mjs` retorna agora `role` granular com `company_id` derivado do banco e permite que `owner` e `manager` atualizem as configurações da empresa. `viewer` é apenas leitura. O Superadmin continua **sem bypass** às APIs privadas, mesmo podendo administrar cadastros e vínculos.
- UI Superadmin: **Empresas → Estrutura → Equipe e permissões**. Usa shadcn/Radix, fundo branco, bordas finas, acentos verde claro, lista real, empty/loading/erro/retry, convites, cópia do link, atualização e confirmação de revogação/troca de cargo.
- UI de proprietário/gerente: **Minhas empresas** após login, seleção de empresa autorizada, equipe com permissões adequadas, senha e MFA opcionais na área **Minha segurança**. Garçom/caixa vê apenas o próprio vínculo e não consegue administrar equipe. Nenhum workspace Food falso.
- Aceitação: link de uso único `https://SEU_HOST/#invite=TOKEN`, passado **manualmente** pelo responsável por um canal confiável (sem e-mail/WhatsApp API). Fragmento `#invite=` evita mandar token ao servidor no request inicial. A UI lê o fragmento e consulta `POST /api/team/invitations/preview` com JSON `{token}` e `Origin` exata, para nunca colocar o segredo na URL HTTP ou nos logs de acesso. **Conta nova** define senha 12–128 caracteres, cria usuário local e entra automaticamente. **Conta existente** precisa autenticar primeiro **com o mesmo e-mail**; o convite nunca substitui senha existente.
- A senha não é enviada por e-mail nem aparece no Superadmin. Nenhuma credencial externa, gateway, token API do WhatsApp, Google OAuth ou serviço pago foi adicionado.

## Matriz de acesso

| Capacidade | Superadmin (admin API) | Proprietário | Gerente | Garçom | Caixa | Legacy viewer |
|---|---|---|---|---|---|---|
| Inspecionar cadastros administrativos | Sim | Não | Não | Não | Não | Não |
| Associar proprietário (convite) | Sim | Não | Não | Não | Não | Não |
| Convidar gerente | Sim | Sim | Não | Não | Não | Não |
| Convidar garçom/caixa | Sim | Sim | Sim | Não | Não | Não |
| Mudar/revogar gerente | Sim | Sim | Não | Não | Não | Não |
| Mudar/revogar garçom/caixa | Sim | Sim | Sim | Não | Não | Não |
| Remover último proprietário ativo | Não | Não | Não | Não | Não | Não |
| Ver equipe da empresa | Sim via admin | Sim | Sim | Não | Não | Não |
| Ler configurações da própria empresa | Somente com vínculo | Sim | Sim | Sim | Sim | Sim |
| Editar fuso da própria empresa | Somente com vínculo e cargo correto | Sim | Sim | Não | Não | Não |
| Mudar senha / configurar MFA pessoal | Sim | Sim | Sim | Sim | Sim | Sim |
| Operação Food | Não implementada | Não | Não | Não | Não | Não |

**Superadmin** consegue administrar membros **somente pela API administrativa separada**, não recebe acesso às configurações privadas do tenant por sua role global. Vínculos adicionais explícitos podem ser usados normalmente.

## Contratos HTTP

| Método | Rota | Acesso |
|---|---|---|
| `GET /api/admin/companies/:companyId/team` | Membros e convites sem segredo | Superadmin, empresa ativa |
| `POST /api/admin/companies/:companyId/team` | Criar convite `{email,role}` | Superadmin, pode atribuir owner |
| `GET /api/tenants/:companyId/team` | Membros/convites | Owner ou manager da empresa ativa |
| `POST /api/tenants/:companyId/team` | Criar convite `{email,role}` | Owner/manager conforme matriz |
| `PATCH .../team/members/:userId` | Trocar cargo `{role}` | Admin, owner/manager conforme matriz |
| `DELETE .../team/members/:userId` | Revogar acesso | Admin, owner/manager conforme matriz |
| `DELETE .../team/invitations/:id` | Revogar convite | Admin, owner/manager conforme matriz |
| `POST /api/team/invitations/preview` | `{token}` no JSON, nunca na URL; `Origin` exata | Token válido, não consumido/revogado, empresa ativa |
| `POST /api/team/invitations/accept` | `{token,password?}` | Novo usuário define senha; existente deve estar autenticado com e-mail coincidente |

O cliente não decide o cargo que recebe. O banco vincula a identidade **ao e-mail informado no convite**; para contas já existentes exige login da própria conta. Todos os POST/PATCH/DELETE verificam a Origin correta, além de cookie e `teamActor` nas rotas administrativas. Empresas desconhecidas, inativas ou sem vínculo retornam 404 nas APIs de tenant para dificultar enumeração. Mutação revalida permissões dentro da transação SQLite.

A resposta da criação de convite contém o token **uma só vez**; a listagem mostra apenas o identificador hash, e-mail, papel e expiração. Nunca repassa o token; se ele se perder, deve-se gerar um novo link. Convites para mesmo e-mail dentro da mesma empresa revogam os anteriores. Há cota de **50 convites por empresa em 24 horas**.

## Segurança, limites e operações

- **Sem verificação independente do e-mail novo**. A posse do link de convite é o fator de admissão; o responsável deve entregar o link diretamente ao destinatário certo e checar sua identidade fora do aplicativo. **Não usar esse fluxo com clientes externos em produção sem revisar verificação/identidade, distribuição, abuso e privacidade.**
- Não compartilhar convites publicamente, em links indexáveis ou logs. Se for perdido, revogar ou reemitir. Expiram em 48h; são uso único e podem ser revogados pela equipe autorizada.
- Convites são registros temporários que precisam de **retenção/limpeza** e monitoramento definidos antes da produção. A aplicação já recusa os expirados.
- Não existe autoinscrição aberta, login por telefone, WhatsApp OTP, e-mail automático, reset de senha por e-mail, upload de documentos ou verificação de identidade fora do link.
- O **primeiro proprietário** precisa aceitar um convite criado pelo Superadmin. O usuário que criou o cadastro administrativo NÃO vira automaticamente proprietário. Nenhuma empresa recebe funcionário ou cargo de forma implícita.
- Credenciais sensíveis: scrypt com sal, sessão HttpOnly, MFA TOTP existente e proteção de Origin. O Superadmin não recebe senhas dos funcionários.
- A gestão de equipes permite vínculos e cargos reais, mas **não cria objetos operacionais**. As permissões de mesas/pedidos serão aplicadas às APIs específicas quando o Food for implementado.
- Before migrar SQLite real, gerar e validar backup; testar restauração e transação v4→v5 em cópia. O projeto não executou migração sobre os dados reais do usuário.
- Testes verificam pelo menos duas empresas, administrador, owner, manager, waiter, signin existente/novo, expiração, revogação, último owner ativo, tentativa cross-tenant e CSRF. Resultados de execução registrados em [TESTING.md](TESTING.md).
- GitHub Actions continua sem runner; testes externos em sandbox não equivalem a CI verde, auditoria independente nem implantação segura.

## Evolução: fundação v6

A migração v6 prepara o workspace **técnico, isolado e vazio** de cada nova empresa, com retry administrativo para legadas e status real consultado por funcionários. O primeiro proprietário ainda ingressa por convite, sem membership automático. **Operação Food continua pendente**, inclusive APIs de mesas, comandas, catálogo e PDV. Veja [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Bloqueio conservador de identidade em produção (17/11/2026)

Em `NODE_ENV=production`, `POST /api/team/invitations/accept` **não cadastra usuário novo pela posse de um link**. Para convite válido destinado a e-mail ainda não registrado, retorna 403 `INVITE_IDENTITY_VERIFICATION_REQUIRED` sem consumir o token, cadastrar usuário ou computar hash de senha. A prévia sinaliza `selfRegistrationAllowed:false` e a tela mostra o login e orientação. Para aceitar, o administrador precisa confirmar a identidade do destinatário por procedimento externo confiável, provisionar a conta manualmente com `npm run auth:create` e transmitir credenciais por canal seguro; somente a conta existente logada com e-mail correspondente poderá ingressar. Em `NODE_ENV=development`/`test`, o fluxo de cadastro local permanece habilitado para QA. Essa barreira não é um serviço de verificação de e-mail nem resolve sozinha o onboarding público; precisam existir política de identidade, controle de entrega, revisão independente e testes de produção.
