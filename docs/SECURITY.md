## Idempotência e autorização no novo fluxo de criação (20/11/2026, PR em revisão)

Ao usar `planCode`, `POST /api/admin/companies` exige chave UUID e incorpora o plano ao fingerprint do cadastro; uma repetição com mesmo ID e diferentes dados gera conflito 409, nunca empresa duplicada. `requireBillingOwner` revalida sessão, cargo owner e MFA obrigatório **dentro da transação SQLite** antes de atribuir o plano. O catálogo versionado bloqueia planos arquivados/inexistentes. Empresa, workspace técnico, convite, contrato experimental e auditoria são atômicos. Admin pode criar sem plano; viewer não pode criar. O link de convite proprietário permanece de uso único e não recuperável em replay. O modal de progresso só confirma conclusão após a resposta da API. **Não declarar QA verde sem executar testes/CI no SHA.** Veja [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md).

---

## Privacidade e autorização da caixa de notificações (20/11/2026, PR em revisão)

O schema v16 guarda notificações por `recipient_id` com FK e deduplicação `(recipient_id,event_key)`; as APIs `/api/admin/notifications` exigem usuário `superadmin` logado, resolvem o destinatário diretamente da sessão, revalidam sessão após corpo mutável, exigem Origin e JSON e não permitem operação por conta cruzada. Viewer pode somente atualizar sua própria caixa de entrada. Segurança não pode ser silenciada nas preferências; textos são estáticos e não inserem telefones, e-mails, senhas, códigos, token, detalhes do evento ou informações privadas de tenants. Filtros e IDs são validados, URLs internas definidas pelo servidor e avisos antigos são descartados após 180 dias pelo trabalho de limpeza. A notificação não substitui a trilha de auditoria nem envia mensagens externas. **Não afirmar homologação antes de npm test/build/Playwright/CircleCI verde.** Veja [NOTIFICATIONS.md](NOTIFICATIONS.md).

---

## Auditoria adversarial de segurança — 20/11/2026 (PR em revisão)

Branch `fix/security-authz-race-audit-20261120`, partindo da `main` em `b1ed6029`, corrigiu uma condição de corrida de autorização em operações administrativas de empresas, provisionamento e equipe: papel e MFA obrigatório são agora revalidados **dentro** da transação SQLite, não apenas antes da leitura do corpo HTTP. O endurecimento foi ampliado para proprietário em gestão de plataforma/convites. O SQLite em disco agora é aberto com `O_NOFOLLOW` e proteção `0600`, inclusive para arquivos legados permissivos.

Testes finais da auditoria em sandbox, após todas as alterações: **151/151 Node**, **9/9 produção simulada**, **7/7 estresse**, **4/4 backup/recuperação**, **53/53 Playwright E2E**, **4/4 navegadores**, build/lint/npm audit PASS (zero vulnerabilidades reportadas). **CircleCI no SHA final segue sem confirmação** (403 pelo conector GitHub). Meta real, HTTPS publicado e restore offsite não foram homologados. Relatório: [SECURITY_DEEP_HOMOLOGATION_2026-11-20.md](SECURITY_DEEP_HOMOLOGATION_2026-11-20.md). Não mesclar ou lançar em produção sem gate oficial.

---

## Central de Segurança Superadmin — alteração em revisão (19/11/2026)

A interface de segurança agora fornece estados de MFA confiáveis, bloqueia mutações sensíveis quando `GET /api/auth/mfa/status` está indisponível, oferece validação de confirmação de senha, diálogos de confirmação para desativar MFA e encerrar sessões globais e aciona a rota protegida preexistente `POST /api/auth/logout-all`. A autorização continua no backend, com senha, segundo fator quando aplicável, revogação transacional de sessões e convites pendentes do owner, e auditoria. Nenhum mecanismo de listagem de dispositivos individuais foi criado.

**Homologação isolada realizada:** 133/133 Node, 9/9 produção simulada, 7/7 estresse, 4/4 recuperação SQLite, 53/53 E2E e 4/4 cross-browser, além de TypeScript/Vite, lint e npm audit aprovados (zero vulnerabilidades no nível moderado). O CircleCI exato permanece não verificado (403); credenciais Meta reais e infraestrutura HTTPS/backup offsite não foram homologadas. Documento: [QA_SECURITY_CENTER_2026-11-19.md](QA_SECURITY_CENTER_2026-11-19.md).

---

## Auditoria adversarial adicional • 19/11/2026 (branch de revisão)

Auditoria em nível de transações e privilégios reproduziu **3 classes novas de defeitos confirmados**, com **5 testes direcionados de regressão**: (1) uma conta `superadmin/owner` criada na mesma transação de um convite que expirava durante o consumo permanecia no SQLite porque o serviço retornava erro sem provocar rollback; corrigido lançando um conflito interno que desfaz a transação inteira; (2) `normalizeEmail` aceitava caracteres de controle invisíveis, permitindo identidades inválidas em convites; agora os rejeita; (3) eventos de convite e concessão de papel no mesmo milissegundo podiam aparecer em ordem invertida, por empate de timestamp e UUID aleatório; timestamps administrativos monotônicos corrigem a cronologia.

**Validações da branch**: `npm test` **133/133**, `npm run test:production` **9/9**, `npm run test:recovery` **4/4**, `npm run test:stress` **7/7**, `npm run build`, `npm run lint`, `npm audit` aprovados; Chromium E2E **47/47** e navegadores Chromium/Firefox/WebKit/mobile **4/4**. Testes executados em sandbox, não CircleCI remoto e não Meta real. Documento com reprodução antes/depois, hipóteses, limites e evidências: [SECURITY_AUDIT_ULTRA_2026-11-19.md](SECURITY_AUDIT_ULTRA_2026-11-19.md). Correções empilhadas sobre a PR #132, **não estão na main**.

---

## Correções da auditoria adversarial (19/11/2026, branch de desenvolvimento)

A revisão da PR #131 encontrou **dez cenários adversariais** ligados à vida útil dos convites globais, rotação de credenciais e limites de WhatsApp. A correção invalida de forma transacional todos os convites ainda pendentes do proprietário quando perde o cargo ou acesso, encerra todas as sessões, muda senha, ativa/desativa MFA ou gira códigos de recuperação. Promoção ou revogação direta do destinatário também elimina links pendentes para sua conta, impedindo reativação involuntária. O CLI de recuperação offline invalida links correspondentes. A limpeza dos buckets WhatsApp agora preserva a janela de 60 minutos do fluxo de convite, mesmo que o fluxo de login use janela de 15 minutos. A auditoria mantém identificação do destinatário após expiração dos metadados temporários.

**Comprovação:** testes específicos falharam antes e passaram após as correções; as suítes Node, produção simulada, backup, estresse, build, lint e E2E passaram isoladamente. Cross-browser repetido em outro sandbox e **4/4 aprovado** (Chromium desktop, Firefox, WebKit, mobile); CircleCI remoto no SHA exato não confirmado. Detalhes e limites em [SECURITY_AUDIT_COSMIC_2026-11-19.md](SECURITY_AUDIT_COSMIC_2026-11-19.md). Não afirmar produção homologada.

---

## Convites administrativos e prova de posse (v12)

A autorização de convite exige proprietário global ativo, senha atual e MFA se ativado, Origin exata e revalidação transacional. Convites são tokens de 256 bits representados em fragmentos de URL e armazenados em SHA-256; expiram em 48h, uso único, com revogação e reemissão atômicas. Convites não podem criar Superadmin apenas pela posse do link. Conta existente aceita depois de login e confirmação de senha/MFA; conta nova requer OTP enviado ao número previamente indicado, via Meta Cloud API, além de senha forte. OTP HMAC não reversível e tentativas/reenvios limitados. **Verificação do WhatsApp confirma controle do telefone, não titularidade de e-mail**. Operador precisa verificar destinatário. A ausência de configuração Meta bloqueia cadastro de novos administradores.

Em produção, todas as contas Superadmin devem configurar MFA antes de acessar operações administrativas. Convites não contornam esta regra. Nenhum teste em sandbox valida template Meta real nem operação de infraestrutura. Consulte [PLATFORM_ADMIN_INVITATIONS.md](PLATFORM_ADMIN_INVITATIONS.md) e [QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md](QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md).

---

## Login WhatsApp OTP, PR #127 (19/11/2026)

A posse de link wa.me não autentica. Vincular exige sessão, senha, MFA existente e confirmação do OTP recebido no número; login OTP mantém MFA obrigatório. HMAC de código (não plaintext), TTL 5 minutos, até 5 erros, limites persistentes por IP/telefone e consumo transacional com cookie após COMMIT. Resposta pública genérica protege existência do número. Sem credenciais e template aprovado da Meta, integração fica desabilitada. Pendente: auditoria independente, revisão LGPD, conta Meta real e CI CircleCI da HEAD. [Guia completo](WHATSAPP_AUTH.md).

## Limpeza de convites e homologação focal (17/11/2026)

`server/store.mjs` agora expõe `pruneExpiredInvitations(db, now)` com janela operacional de **30 dias após a expiração**; `server/team.mjs` também aciona a limpeza na criação de convites. A lista de membros/convites ativos e a trilha `tenant_audit` são preservadas. Testes automatizados confirmaram a purga e a barreira de identidade no modo produção. **21/21 testes selecionados PASS** no sandbox Node 24.22.3, cobrindo `tests/api.test.mjs`, `tests/team.test.mjs`, `tests/provisioning.test.mjs`, `tests/invitation-retention.test.mjs` e `tests/production/invite-identity.test.mjs`. A bateria completa/CI da HEAD ainda não foi repetida; política LGPD completa segue aberta.

# Modelo de segurança e limites reais

**Não é pentest nem atestado de produção.** Este documento descreve controles presentes no código do snapshot de 2026-11-16 e riscos ainda abertos. Implementação principal em `server/app.mjs`, `store.mjs`, `mfa.mjs`, `password.mjs`, `config.mjs`.

## Revisão de concorrência de credenciais e backup (17/11/2026)

No commit `6a0de7cd881b9719c995ceef6baff8b0385b0af3` foram corrigidos dois riscos anteriormente não cobertos. Durante scrypt assíncrono, login e ações sensíveis agora revalidam sessão, hash de senha, estado MFA e usuário ativo. O login cria sessão sob `BEGIN IMMEDIATE` com revalidação final, enquanto mudança de senha usa guarda transacional e `WHERE password_hash = ?`. `tests/auth-races.test.mjs` reproduziu três violações no código antigo (status 200/200/204 em vez de 401) e passou após a correção. A gravação de backup/restore passou a usar o mesmo descritor exclusivo `wx` sem reabertura e testes de sobrescrita/symlink. Evidência detalhada em [HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md).

Esses controles não são pentest independente, nem comprovam prontidão para clientes reais. Convite por link sem verificação independente do e-mail, CircleCI da HEAD sem evidência verde, TLS real, backup offsite e monitoramento continuam pendentes.

## Fronteiras de confiança

1. **Navegador não é confiável.** Qualquer parâmetro, role, company id, status, Origin e cookie precisam de validação no servidor.
2. **Servidor/API** deve validar autenticação e autorização com SQLite em cada operação protegida. Esconder menu no React NÃO é autorização.
3. **Proxy** só é confiável se identificado por `AUTH_TRUSTED_PROXY_IP` e se sobrescrever `X-Real-IP`. Não confiar em cabeçalho fornecido pelo cliente diretamente.
4. **Banco SQLite/segredos** são recursos locais privilegiados; restringir acesso do usuário do SO, arquivos, backup e diretórios.
5. **Fundação de isolamento lógico v4 + RBAC de equipes v5 existe** para configurações e administração de acesso, sem dados operacionais Food. Nunca anunciar separação de dados operacionais que ainda não existem nem confundir banco único com isolamento físico.

## Controles implementados

| Ameaça | Controle | Limitação |
|---|---|---|
| Roubo de senha em DB | scrypt `N=131072,r=8,p=1`, sal 16 bytes, hash 64 bytes | Revisar política de senhas comprometidas e monitoramento |
| Sessão em JS/XSS | Token aleatório opaco 32 bytes em cookie HttpOnly, só SHA-256 no DB; `SameSite=Strict` | HTTPS/CSP reais ainda exigem homologação no proxy |
| Fixação/elevação | Sessão nova após login, role atual conferida por SQL; revogação nas mudanças | Revisar regras por tenant antes de criar operação |
| CSRF | Origin exata para mutações + cookie Strict | Proxy deve preservar Origin; testar no domínio final |
| Brute force | Buckets HMAC em SQLite, 8 falhas/conta e 20/IP a cada 15 min; ações sensíveis limitadas | Uma instância; proxy de origem correto; proteção edge futura |
| Scrypt DoS | Até 2 verificações caras simultâneas por processo | Adicionar observabilidade/carga real |
| SQL injection | `prepare` com parâmetros, validação filtros e escape LIKE | Revisar toda consulta nova |
| MFA | TOTP 6 dígitos/30 s, ±1 janela e controle de replay; AES-GCM at-rest; recovery codes HMAC de uso único | Fluxo TOTP completo ainda sem E2E de navegador |
| Vazamento de QR | Encoder QR vendorizado executado no navegador; não usa imagem externa | Segredo aparece na etapa de inscrição e precisa proteção de tela/browser |
| Operação repetida | UUID de idempotência e fingerprint transacional | Cliente antigo que omite UUID não tem essa proteção |
| Auditabilidade | `auth_audit` e `admin_audit` registram eventos e transições, sem senha | Observabilidade central e antifraude ainda pendentes |
| Backup | snapshot, AES-256-GCM, integridade, restore em caminho novo | Agendamento/offsite/restore drill não executados |
| Exportação administrativa CSV | GET exige sessão Superadmin e filtro validado; SQL preparado, streaming, auditoria; escaping de fórmula e aspas | Dados pessoais no arquivo exigem guarda; sanitização CSV não é infalível em todos os editores |
| WhatsApp click-to-chat | Link wa.me apenas após clique, com número validado e abertura isolada via noopener | O número pode ser enviado ao WhatsApp quando a pessoa clicar; não há API Business, OTP ou envio automático |

## Credenciais e configuração

- `auth:setup` cria `.env` modo 0600 e `MFA_ENCRYPTION_KEY` aleatória com 64 hex.
- `backup:setup` cria `BACKUP_ENCRYPTION_KEY` independente (64 hex) em `.env`.
- Em produção, exigir `NODE_ENV=production`, `APP_ORIGIN=https://DOMINIO` EXATO, `AUTH_HOST=127.0.0.1` quando o proxy é local e `AUTH_TRUSTED_PROXY_IP` correspondente.
- `__Host-planora_session` em produção requer Secure, HttpOnly, Path=/, SameSite=Strict; em desenvolvimento cookie chama `planora_session`.
- Não publicar `.env`; não colocar chaves em componentes React, URL de logs, documentação, traces ou mensagens de erro.

## MFA e ciclo da conta

- Cadastro de usuário por **terminal local interativo**, sem endpoint público. Perfil inicial `user`; papel Superadmin concedido via CLI offline e sessões revogadas.
- Após senha correta e MFA ativo, login requer TOTP ou código de recuperação. A ativação confirma um código; mostra códigos de recuperação uma única vez e revoga sessões anteriores.
- Alterar senha e desativar MFA exigem senha atual + segundo fator se ativo; logout-all também. Desativar/ativar MFA cria sessão substituta segura; alterar senha encerra sessão.
- MFA perdido: recuperação em duas pessoas (#67, v25) — operador autorizado abre a solicitação no console (`auth:disable-mfa --requested-by <superadmin>`), outro Superadmin aprova via API após a espera mínima, e o operador executa (`disable-mfa --execute <request-id>`); cada passo é auditado, nunca exposto como reset de passo único.

## Validações de requisição

- API `/api` same-origin; POST/PATCH exigem Origin exata e JSON; corpo máximo 8192 bytes.
- JSON erro: `{code,message}`; status 401 sessão ausente, 403 papel ou Origin recusada, 409 conflito, 429 limite, 500 erro sanitizado.
- `GET /api/health` informa apenas saúde básica do SQLite; não é verificação de prontidão de todos os serviços.
- Content Security Policy restritiva na API; CSP do frontend é responsabilidade do proxy (Caddyfile exemplo).

## Isolamento tenant de dados existente (v4)

- `company_memberships` exige associação explícita de um usuário a uma empresa, sem atribuição automática (inclusive Superadmin). Consulta `tenantContext` usa banco para confirmar **empresa ativa + usuário ativo + vínculo**.
- `GET /api/tenants` retorna só empresas vinculadas; GET/PATCH de settings usam `company_id` do contexto autorizado em SQL parametrizado. PATCH exige owner ou manager e revalida vínculo dentro da transação antes da escrita, além de Origin exata.
- Identificadores de tenant inexistentes, revogados ou de outras empresas retornam 404 idêntico. Testes verificam Alice/empresa A e Bob/empresa B, usuário inativo, empresa inativa, role Superadmin sem vínculo e tentativa de body spoofing.
- Console Superadmin pode examinar apenas metadados de isolamento em API administrativa separada. O modal shadcn não abre o acesso privado de tenants.
- **Limite:** SQLite único não fornece RLS nativa; a fronteira depende de `company_id` e contexto seguro em toda API futura. **Papéis detalhados e convites v5 existem**, mas provisionamento e auditoria operacional Food ainda não. Veja [TENANCY.md](TENANCY.md).

## Segurança da gestão de equipe v5

- Atribuição de proprietário só pela API do Superadmin; owner pode gerir manager/waiter/cashier, manager só waiter/cashier. Toda mudança é validada por `teamActor` em consulta ao banco dentro da transação; sem confiar em opções escondidas na UI.
- Links de convite usam token 256-bit aleatório guardado apenas como SHA-256, validade 48h, uso único, revogação, substituição e associação exata ao e-mail. Listas não contêm token. A prévia usa `POST /api/team/invitations/preview` com `{token}` em JSON e `Origin` exata; a rota antiga com token no URL foi removida para reduzir vazamento por logs HTTP/proxy. O fragmento `#invite=` é mantido apenas no navegador; o corpo da requisição também não deve ser registrado. Não há mecanismo externo de e-mail nem SMS/WhatsApp API.
- **Limitação crítica de produção:** para novos usuários, posse do link confirma o destinatário, **não** uma verificação independente do e-mail. Compartilhar apenas por canal confiável; definir verificação real, proteção contra abuso, retenção e política LGPD antes de clientes reais.
- Senhas de usuários novos são derivadas por scrypt e nunca reveladas ao Superadmin. Usuários existentes devem fazer login para aceitar convites. Revogação de vínculo é efetiva na requisição seguinte, sem depender de expiração de sessão.
- Proteção do último proprietário **ativo** e bloqueio de autoalteração; auditoria com cargo e ID, sem guardar senha/token em claro. API de tenant segue bloqueada a Superadmin sem membership explícito.
- Testes de fluxo e regras no [TEAM.md](TEAM.md) e em `tests/team.test.mjs` + `tests/e2e/team.spec.ts`.

## Escrita exclusiva e íntegra de backups (hardening 17/11/2026)

- `server/backup.mjs` escreve dados criptografados e arquivos restaurados usando o **mesmo descritor** aberto com `wx` (0600). Não fecha/reabre com `w`, impedindo troca de symlink durante esse intervalo. Chama `sync()` no arquivo escrito e remove destino parcial em erro de cópia. A validação AES-GCM e `PRAGMA integrity_check`/FK ocorre antes da publicação.
- `tests/backup.test.mjs` recusa arquivo existente e symlink de destino sem alterar sentinel; testes de WAL/restauração continuam válidos. Segundo sandbox Node 24.22.3: backup/persistência 4/4, recovery 4/4, stress 7/7.
- **Limite de produção:** ainda é preciso projetar retenção, backup offsite, política de chaves, fsync do diretório e recuperação real após falha de energia; a proteção acima não homologa armazenamento de produção. Veja [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md).

## Riscos a resolver ANTES de produção

- CI verde **executado**, não falso status (problema atual de alocação de runner).
- TLS/HSTS/CSP reais, cookie Secure e isolamento do backend no host final.
- Revisão independente, teste de carga e concorrência/DoS, edge rate limit, alertas, monitoramento/retention, gerência de segredos e rotação.
- Backups offsite, chave recuperável, procedimentos e teste periódicos de restauração.
- Privacidade/LGPD: inventário de dados, política de retenção/exclusão, acesso a informações pessoais e plano de incidentes.
- Para multiempresa: contexto seguro, ACL/RBAC por tenant, filtros de query obrigatórios, validação cross-tenant adversarial e prevenção de acesso horizontal.
- Para WhatsApp, Gemini, gateway e impressão: modelagem de abuso, custos, logs, chaves e limites antes de conectar provedores.

## Checklist obrigatório de PR sensível

- [ ] Autorização validada no servidor, com teste para role ausente e acesso proibido.
- [ ] Entradas validadas, SQL parametrizado, mesma origem e sem dados secretos na resposta/log.
- [ ] Alteração transacional e idempotente quando aplicável.
- [ ] Tests HTTP e E2E de sucesso/falhas cobrindo ataques relevantes.
- [ ] Schema legada e backup/rollback considerados.
- [ ] Documentação do contrato/ameaças atualizada.
- [ ] Evidência de teste e monitoramento do ambiente real antes de declarar produção.

## Superfícies v5/v6 adicionadas (revisão pendente)

- Serviço de equipe reconfirma no SQLite papel e ativação do Superadmin antes de cada mutação. Revogação invalida novos convites mesmo com objeto de ator antigo.
- Links de convite são bearer tokens de uso único: distribuição manual e posse do link **não validam e-mail de conta nova**. Exigem avaliação de identidade, abuso, retenção e recovery antes de produção externa.
- `POST /api/admin/companies/:id/provision`: Origin exata, corpo `{}`, sessão e papel Superadmin atualizados; transação `BEGIN IMMEDIATE` e contador de tentativas; empresas inativas não podem ser preparadas.
- `GET /api/tenants/:id/workspace`: escopo de empresa derivado de associação persistida; Superadmin global sem bypass. Status técnico não concede privilégios operacionais.
- Após erro inesperado no banco, a tentativa é revertida e registra `failed` apenas quando ainda é possível escrever com segurança. Revisar logs internos, operações de backup, isolamento e restore antes de ir à produção.
- A presente branch foi validada em sandbox para backend e build, **mas não** possui pentest, E2E final, auditoria independente ou CI remoto verde; ver [TESTING.md](TESTING.md).

## Auditoria de criação assistida e idempotência (20/11/2026, PR #147 em revisão)

Foi reforçada a validação de telefone em `server/admin.mjs`: campos de telefone na criação e edição só aceitam símbolos de formatação e **8–15 dígitos reais**; valores como `++++++++` são recusados. A UI aplica a mesma regra, mas o backend é autoridade. Em replay de `createCompany` (chave pertencente ao mesmo autor e fingerprint idêntico), a empresa existente agora devolve o contrato trial atual apenas se a requisição original incluía um plano; **não cria outra licença nem expõe token do convite**. Conflito `IDEMPOTENCY_CONFLICT` exibe orientação de conferência e não oferece retry inseguro. Durante o envio, o modal de progresso não pode ser fechado acidentalmente via Escape, X ou clique externo. Ilustrações externas usam `referrerPolicy=no-referrer`, fallback acessível, e deixam o risco de CDN/terceiros explícito; validar direito de uso das thumbnails antes do lançamento. 
Para evitar bloqueio indefinido, a chamada HTTP de criação tem timeout de 45s no cliente. Após timeout ou falha de rede, **a operação é considerada incerta** até confirmação; o botão de retry preserva a mesma idempotencyKey, permitindo resposta de replay sem nova empresa. Testes de backend e navegador ainda **não foram executados** nesta revisão; não afirmar homologação.
