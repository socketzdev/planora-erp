# Homologação de segurança profunda — Planora (20/11/2026)

> **Escopo auditado:** login, sessões, MFA, Superadmin, permissões de equipe, convites, isolamento por empresa, WhatsApp OTP, SQLite, backups e configurações de implantação. Base inicial: `main` em `b1ed6029928355595787c27d818b6d9530bc64bf`. Correções nesta branch: `fix/security-authz-race-audit-20261120`.

## Método e referências

Foram lidas as skills instaladas `superpowers/systematic-debugging`, `superpowers/test-driven-development`, `superpowers/requesting-code-review`, `superpowers/writing-plans` e `vercel/vercel-sandbox`. A revisão usou abordagem adversarial do OWASP ASVS 5.0, OWASP Business Logic Security e Authorization Testing Automation:

- https://asvs.owasp.org/
- https://cheatsheetseries.owasp.org/cheatsheets/Business_Logic_Security_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Testing_Automation_Cheat_Sheet.html

Analisamos invariantes de identidade, papel administrativo, bloqueio de acesso após revogação/MFA, sessão, posse de convite, separação entre tenants, isolamento de filesystem e ausência de segredos em respostas/logs. Testes de unidade/HTTP em banco isolado e execução Playwright local não substituem pentest externo ou homologação de produção.

## Achados e remediação

### SEC-01 — TOCTOU de autorização administrativa [ALTO, CORRIGIDO NA BRANCH]

**Causa raiz:** autorização de Superadmin antes de `await readJson(req)` podia ficar obsoleta quando privilégios eram removidos durante o envio do corpo. Serviços `createCompany`, `updateCompanyStatus`, `provisionWorkspace` e mutações de equipe confiavam no papel do ator capturado antes da transação.

**Reprodução:** cenários RED confirmados antes da correção: criação/edição de empresas com role revogada, provisionamento, convites de equipe e requisição POST parcialmente enviada que recebia revogação de privilégios antes de completar o payload. O fluxo HTTP chegou a criar uma empresa mesmo após o usuário perder acesso.

**Correção:** `platformWriteAllowed(db, actorId, requireMfa)` verifica estado de usuário diretamente no SQLite, dentro da transação que efetiva a mutação. `server/admin.mjs`, `server/provisioning.mjs`, `server/team.mjs` e `server/app.mjs` negam acesso obsoleto com `ADMIN_READ_ONLY`/403 ou `TEAM_FORBIDDEN`/403. Se a mudança no banco vier de outro processo, o lock transacional impede o uso do estado antigo durante a gravação.

**Regressões:** `tests/security-authz-race.test.mjs`, com fluxo HTTP e acessos diretos aos serviços. Preservada a leitura de equipe pelo papel `viewer`, sem permitir mutações. Corrigido o fixture de migração `tests/team.test.mjs` que usava indevidamente papel `user` para o ator administrativo.

### SEC-02 — Estado obrigatório de MFA entre checagem e gravação [ALTO, CORRIGIDO NA BRANCH]

**Causa:** o MFA obrigatório em produção era verificado na entrada da requisição, mas a confirmação transacional de permissões podia ocorrer depois de alteração de segredo MFA. Para operações administrativas sensíveis, a transação agora também exige `mfa_secret_cipher IS NOT NULL` em produção.

**Correção:** verificação transacional ligada ao contexto de produção em empresas, provisionamento, equipes, permissões de plataforma e convites administrativos. Testes em `tests/security-authz-race.test.mjs` e `tests/security-platform-mfa-tx.test.mjs` cobrem concessão, rebaixamento, revogação, criação e cancelamento de convite.

### SEC-03 — Permissões de arquivo SQLite e alvo simbólico [MÉDIO/ALTO, ENDURECIDO NA BRANCH]

**Causa:** abrir um caminho SQLite diretamente podia criar ou preservar arquivos com modo de acesso herdado do `umask` do processo, e aceitar link simbólico em caminho de banco configurado. Em diretório compartilhável, isso poderia expor dados sensíveis.

**Correção:** `server/db.mjs` cria/abre o alvo com `O_NOFOLLOW`, força `0600` pelo descritor antes do SQLite, e restringe o arquivo de banco. Testes `tests/sqlite-file-permissions.test.mjs` validam permissões de SQLite/WAL/SHM, atualização de arquivo legado permissivo e rejeição de symlink. Mantenha a pasta do banco administrada pelo usuário de serviço, sem diretórios manipuláveis por terceiros.

## Controles existentes inspecionados

- Sessão: 32 bytes aleatórios, hash SHA-256 em SQLite, expiração idle/absoluta, cookie HttpOnly + SameSite=Strict + Secure/`__Host-` em produção, revogação por senha/logout/MFA.
- Origem e limites: verificação exata de `Origin` em mutações, JSON de tamanho limitado, tempo máximo HTTP, quotas de login e de OTP, IP de proxy confiável estrito.
- MFA: segredo TOTP cifrado AES-256-GCM, rejeição de repetição de etapa, códigos de recuperação de uso único, MFA obrigatório em produção para Superadmin.
- Banco/tenant: SQL parametrizado, transações SQLite com escrita serializada, validação de papéis no servidor e isolamento de empresas nas consultas.
- WhatsApp: sem OTP falso quando a Meta não está configurada, desafios temporários e de uso único, envio persistente cifrado, revogação ao trocar vínculo, código vinculado à sessão ao associar telefone.
- Implantação: API em loopback, Caddy HTTPS e cabeçalhos de proteção definidos em templates; snapshots criptografados AES-256-GCM e ferramentas de verificação/restauração.

Esses pontos foram inspecionados e cobertos em graus diferentes pelos testes. **Não** constituem prova de ausência total de vulnerabilidades.

## Evidências de testes em ambiente isolado

Node.js 24.22.3, sandbox temporária sem banco de produção:

| Comando / grupo | Resultado observado |
|---|---|
| `npm ci --no-audit --no-fund` | PASS, 291 pacotes |
| `npm run build` + `npm run lint` | PASS |
| `npm audit --audit-level=moderate` | PASS, 0 vulnerabilidades reportadas |
| `npm test` | PASS, 148/148 após correção da autorização e MFA |
| `node --test tests/sqlite-file-permissions.test.mjs` | PASS, 3/3 (filesystem) |
| `npm run test:production` | PASS, 9/9 |
| `npm run test:stress` | PASS, 7/7 |
| `npm run test:recovery` | PASS, 4/4 |
| `CI=true npx playwright test --workers=2` | PASS, 53/53 (antes da última alteração isolada de permissão de arquivo) |
| `CI=true npm run test:compat` | PASS, 4/4 (Chromium, Firefox, WebKit, mobile) |

**Nota sobre o browser:** a primeira suíte Playwright teve 28 testes bloqueados por binário Chromium ainda não instalado; após concluir a instalação, a repetição integral foi 53/53. Não confundir falha de provisionamento do ambiente com defeito do código. Uma última repetição integral de todos os gates sobre a árvore com o endurecimento do SQLite foi iniciada, porém o sandbox atingiu o limite de duração e foi encerrado antes de retornar o resultado; por isso não há certificado de PASS conjunto no SHA final. Os 148 testes Node executados antes desse último ajuste, os 3 testes isolados de filesystem, 53 Playwright e 4 de compatibilidade são evidências válidas **de execuções distintas**. Uma execução única e completa no SHA final segue pendente no CircleCI.

## Gates de liberação ainda não comprovados

1. **CircleCI remoto**: `planora-ci / planora-quality` no SHA exato da PR. O conector GitHub negou acesso ao status remoto com HTTP 403. **Não declarar CI verde nem fazer merge sem esse gate.**
2. **WhatsApp real**: envio por conta Meta aprovada, falha de entrega, latência e quota externa com números de teste autorizados. Os testes atuais usam fakes.
3. **HTTPS/Caddy de produção**: testar domínio real, TLS/HSTS, headers em proxy configurado, topologia de rede, credenciais de produção e regras operacionais.
4. **Backup offsite**: agendamento real, retenção, credenciais rclone, verificação externa e restore independente num host de homologação.
5. **Pentest manual independente**: inspeção de sessão, autorização, XSS, CSRF, roteamento, acesso aos arquivos, falhas de infraestrutura e lógica de negócio em um ambiente publicado.
6. **Segredos e permissões operacionais**: validar `MFA_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY` independentes e protegidas, `/etc/planora` e o diretório SQLite com owner/ACL corretos, além da política de patching.

**Veredito:** remediações confirmadas nos testes locais; sem evidência suficiente para atestar segurança absoluta ou liberação comercial. Manter mudanças em PR até CircleCI exato, revisão e gates operacionais.
