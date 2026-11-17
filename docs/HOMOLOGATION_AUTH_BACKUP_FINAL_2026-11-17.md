# QA de autenticação e backup: snapshot completo verificado (17/11/2026)

**PR:** [#127](https://github.com/socketzdev/planora-erp/pull/127)  
**Branch:** `feat/team-and-workspace-foundation-v6-20261117`  
**Commit funcional testado:** `6a0de7cd881b9719c995ceef6baff8b0385b0af3`  
**Ambiente:** Vercel Sandbox efêmero em Linux, Node.js **24.22.3**, Playwright **1.65.1**, SQLite e credenciais sintéticos.  
**Importante:** esta homologação substitui os números de snapshots anteriores em [HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md). Após registrar este documento há apenas mudança documental, não funcional.

## Correções implementadas

### 1. TOCTOU na gravação de backup/restauração

- `server/backup.mjs` anteriormente usava criação exclusiva `wx`, fechava o descritor, e reabria o caminho com `w` para gravar. Esse intervalo poderia permitir substituir o destino entre abertura e escrita em diretório não protegido.
- Agora `copyToNewFile()` usa o **mesmo descritor aberto com `wx`** desde a criação até a cópia, executa `sync()`, fecha e limpa arquivo incompleto em falha. Backups existentes, alvos já ocupados e symlinks são recusados.
- `tests/backup.test.mjs` exercita a rejeição de sobrescrita, symlink para arquivo sentinela e preservação do backup original.

### 2. Estado de autenticação obsoleto durante scrypt assíncrono

Três testes adicionais foram criados em `tests/auth-races.test.mjs`, injetando mudanças no SQLite **após a leitura inicial do usuário** e antes de a verificação assíncrona da senha terminar, sem timers nem sleeps:

1. **Senha substituída durante login:** no código anterior a resposta foi 200 quando deveria ser 401, emitindo sessão após aceitar hash antigo.
2. **MFA habilitado durante login:** no código anterior a resposta foi 200 sem código MFA; expectativa 401, sem criar sessão.
3. **Senha modificada e sessão revogada durante alteração de senha:** código anterior respondeu 204 e permitiu sobrescrever hash mais novo; expectativa 401, preservando novo hash.

Todos os três cenários **falharam no código anterior e passaram depois da correção**:
- `login()` recarrega a linha do banco após scrypt, compara hash da senha e estado de MFA e revalida ambos dentro de transação SQLite `BEGIN IMMEDIATE` antes de emitir a sessão.
- `requireFreshSensitiveUser()` reconfirma sessão ativa, identidade, hash e MFA após a verificação assíncrona, antes de mutações sensíveis; troca de senha reconfirma dentro da transação e usa `UPDATE ... WHERE password_hash = ? AND active = 1` para impedir sobrescrita concorrente.
- O tratamento usa 401 para sessão inválida/credenciais alteradas. Login por senha antiga não substitui nem ignora MFA recém-ativado.

## Evidência de execução integral nesta versão

Código reconstruído do repositório privado através do conector GitHub, **149/149 arquivos executáveis/configuração/testes/recursos verificados por Git blob SHA-1** contra a árvore do commit acima; os 38 documentos Markdown não fazem parte dessa contagem. O `npm ci --no-audit --no-fund` instalou 521 pacotes, com aviso sobre postinstall não aprovado de `msw`, sem falha.

| Comando real | Resultado |
|---|---|
| `npm test` | **67/67 PASS**, 0 falhas, includes races e backup |
| `npm run build` (TypeScript + Vite 8) | **PASS**, 2.096 módulos transformados |
| `npm audit --omit=dev --audit-level=high` | **PASS**, 0 vulnerabilidades reportadas |
| `npm run test:production` | **8/8 PASS**, configurações, cookies, HTTPS simulated e smoke somente leitura |
| `npm run test:stress` | **7/7 PASS**, 1.300.000 verificações **determinísticas**, não 1,3 milhão de usuários |
| `npm run test:recovery` | **4/4 PASS**, WAL/restore criptografado/SQLite multiprocesso |
| `CI=true npm run test:e2e` | **43/43 PASS** em Chromium real, banco SQLite descartável |
| `CI=true npm run test:compat` | **4/4 PASS**, Chromium desktop, Firefox, WebKit, Chromium mobile |
| Teste focal inicial de backup + persistência + races | **7/7 PASS** |

As bibliotecas Linux do Playwright foram instaladas **apenas no sandbox**, sem modificar arquivos versionados. As suites HTTP/Playwright usaram servidores e dados efêmeros. Nenhuma integração externa real, banco de cliente, conta de produção ou cobrança foi tocada.

## Bloqueios não resolvidos: produção = NO-GO

- A PR #127 permanece aberta na branch e **não foi integrada à `main`** nesta revisão.
- GitHub Actions `Quality checks` no commit `6a0de7cd` terminou `failure` com dois jobs, ambos de **0 steps**; não houve testes em runner. Run GitHub `44139466457`. Portanto **não afirmar CI verde**.
- CircleCI confirmou historicamente execução verde no commit anterior `9a49d701cd` via captura do proprietário, mas **não há comprovação de CircleCI verde na HEAD final desta PR nem na `main`**. É necessário verificar e revisar gates da branch, sem burlar checks.
- Sem domínio HTTPS final, deploy monitorado, teste de restauração offsite, pentest independente, revisão LGPD e verificação independente do e-mail de convite para usuários novos. Esses testes não atestam segurança absoluta nem prontidão comercial.
- Não existe login/OTP por WhatsApp, billing real, agente IA operacional nem Planora Food operacional; links de WhatsApp atualmente são apenas click-to-chat.
- **Escopo congelado:** não iniciar mesas, pedidos, comandas, cozinha, PDV, estoque, impressoras nem telas Food sem instrução expressa.

## Próximos gates recomendados

1. Confirmar execução CircleCI da HEAD da PR, incluindo 67 Node, 43 E2E, 4 compat, produção, stress, recovery e auditoria. Não confundir execução do sandbox com remoto.
2. Revisar diferenças da PR e fazer merge somente com checks obrigatórios íntegros, se autorizado; repetir CI na `main`.
3. Para produção: domínio TLS, deploy como usuário sem privilégios, logs/alertas, backup offsite e restauração verificada, identidade de convites e revisão independente de segurança.
4. Manter o Food explicitamente fora do escopo até novo pedido.

Referências complementares: [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md), [ENGINEERING_SKILLS.md](ENGINEERING_SKILLS.md).
