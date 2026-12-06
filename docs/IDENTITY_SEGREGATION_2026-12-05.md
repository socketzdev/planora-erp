# Segregação de identidade e runtime (#66) — 05/12/2026

Homologação Planora Food 2026-12-05, §3: identidade (usuários, sessões,
segredos MFA) e runtime (empresas, Food, billing, auditoria) vivem num
único SQLite (`./data/planora-auth.sqlite`), num único processo, sob um
único usuário de SO. A premissa original da issue (Better Auth + Postgres
+ RLS) está desatualizada — o Planora usa auth próprio sobre SQLite — mas
o problema é real: um defeito ou vazamento no runtime expõe a identidade,
e vice-versa.

## Experimento: separar o arquivo de identidade — NÃO é seguro fazer agora

Tentativa considerada: mover `users`, `sessions`, `recovery_codes` e
segredos MFA para um segundo arquivo SQLite (`planora-identity.sqlite`)
anexado com `ATTACH`, mantendo o runtime no arquivo atual.

**Resultado: inviável sem reescrever a camada de dados.** Medido no HEAD
`f87e16e`:

- **34 `REFERENCES users(id)` em `server/*.mjs` (38 contando
  `server/routes/`)**: chaves estrangeiras de `sessions`, `companies`,
  `company_memberships`, `admin_audit`, `tenant_audit`,
  `company_invitations`, `platform_admin_invitations`,
  `billing_subscriptions`, `billing_events`, `food_workspaces`,
  `whatsapp_challenges` e outras. SQLite **não permite `REFERENCES`
  para uma tabela de um banco anexado** — referências cruzadas entre
  arquivos não são verificadas. Mover `users` para outro arquivo
  desligaria a integridade referencial de todas essas tabelas.
- **~120 linhas em `server/` tocam a tabela `users`** (104 ocorrências
  de `FROM/JOIN/INTO/UPDATE users`): consultas não qualificadas com o
  nome do banco anexado perderiam o vínculo ou passariam a ler a tabela
  errada. Qualificar tudo (`identity.users`) exigiria tocar dezenas de
  arquivos e todos os testes de concorrência que dependem de FK.
- Não existe hoje nenhum `ATTACH` no servidor; introduzi-lo também
  criaria dois WALs, dois backups e duas superfícies de permissão de
  arquivo para manter sincronizadas.

Separar só o arquivo, sem separar o processo, também não isola nada: o
mesmo processo Node continuaria lendo os dois bancos com as mesmas
credenciais. Separação de arquivo sem separação de processo é teatro.

## Fase 1 (esta entrega): segregação por uso de chave

Sem mover dados, o risco concreto e endereçável agora era a reutilização
da mesma chave MFA como chave HMAC em vários lugares: um vazamento de
saída HMAC não deve ajudar a atacar a chave AES-256-GCM, e vice-versa.

- `deriveSubkey()` (`server/mfa.mjs`): HMAC-SHA256 com rótulos de
  propósito (`subkey:v1:<purpose>`). A chave de cifragem MFA continua
  sendo a chave AES; todo uso HMAC deriva uma subchave rotulada.
- Migrado nesta entrega: hashes de recovery codes (`recovery-code`) e
  buckets de rate limit (`rate-limit`, `api-rate-limit`).
- **Ainda usam a chave MFA crua como HMAC — migração separada, PR
  pequena, fora desta entrega:** HMACs do WhatsApp
  (`server/whatsapp.mjs`) e de convites de plataforma
  (`server/platform-invitations.mjs`, `server/team.mjs` owner-OTP).
- **Atenção ao deploy: os recovery codes armazenados sob o HMAC de
  chave crua são invalidados por esta mudança.** Após o deploy, cada
  usuário com MFA deve reemitir seus códigos
  (`POST /api/auth/mfa/recovery/rotate`, que exige senha + fator).
  Códigos antigos simplesmente não conferem mais — não há migração
  possível sem conhecer os códigos em claro.

Também nesta entrega (mesmo tema, #66/#67): rate limit fixo por escopo
em `/api/*` (`server/rate-limit.mjs`), hash chain do `auth_audit` com
IP/user-agent/detalhes (`server/store.mjs`), recuperação de MFA em duas
pessoas (`server/mfa-recovery.mjs`) e retenção de `tenant_audit` na
exclusão de empresa (schema v25, `server/security-schema.mjs`).

## Caminho de migração (decidir antes do primeiro cliente pagante)

| Opção | O que é | Custo | Isola de verdade? |
|---|---|---|---|
| **A. Serviço de identidade separado** | Processo Node próprio (ou serviço dedicado) com seu próprio SQLite, expondo só uma API interna autenticada (ex.: validar sessão, trocar senha, MFA). O runtime nunca lê `users`/segredos diretamente. | Alto: nova fronteira de rede/IPC, contrato de API, testes de integração, deploy de dois processos. | Sim — processo, memória e arquivo separados. |
| **B. Postgres + RLS** | Migrar identidade e runtime para Postgres, com Row-Level Security por tenant e papéis de banco distintos para identidade e runtime. | Altíssimo: reescrever a camada SQLite (`node:sqlite`, WAL, backups cifrados, migrações v1–v25), hospedagem, operação. | Sim — e resolve também o teto de escala do SQLite single-instance. |
| **C. Separação só de deploy** | Mesmo código, dois arquivos/processos no mesmo host, sem fronteira de confiança. | Baixo. | **Não.** O mesmo host, SO e operador acessam tudo; não é segregação, é organização de arquivos. |

**Recomendação:** decidir entre **A e B antes do primeiro cliente
pagante**. A é o passo incremental coerente com a arquitetura atual
(monolito Node + SQLite) e pode ser feita sem trocar o banco; B é a
resposta definitiva, mas só faz sentido junto com a decisão de sair do
SQLite (ver homologação §4 — teto estrutural single-instance). C não
deve ser apresentada como mitigação da #66.

Até lá, as mitigações vigentes são: fase 1 acima, backups cifrados com
chave distinta da MFA, `.env` e banco com `0600`, `O_NOFOLLOW`, e
auditoria com hash chain (`audit-verify` / `audit-export` no CLI).
