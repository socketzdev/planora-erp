# Deployment e homologação: NÃO liberado para produção

A aplicação atual entrega a fundação administrativa do Superadmin, ainda **não homologada para clientes reais**. O ambiente Linux local passou pela bateria de segurança e pelos novos testes de configuração de produção (**8/8 PASS**), mas o domínio/servidor HTTPS, monitoramento e backup offsite **não foram implantados**. Os arquivos `deploy/Caddyfile.example`, `deploy/planora-api.service`, `deploy/planora-backup.service/.timer` e `deploy/planora.env.production.example` são **modelos**, não prova de deploy. Consulte [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md) para o plano de liberação e blockers.

## Instalação, observabilidade e backup — progresso em 06/12/2026

Branch `fix/homologacao-deploy-20261205` (não mergeada, sem deploy em servidor real) adicionou o caminho de instalação e a observabilidade que faltavam, validados por instalação `--prefix` local e suíte Node (383/383):

- **`deploy/install.sh --domain <domínio>`**: instala Caddy + systemd + Node 24 como usuário dedicado `planora` — diretórios de dados 0700, app 0750, env 0600, chaves MFA e de backup independentes (recusa sobrescrever sem `--force-env`, com lembrete de cópia offline da chave de backup), `npm ci` + build + `npm prune --omit=dev`, as 5 unidades systemd, Caddyfile renderizado a partir do domínio, `systemd-analyze verify` e verificação viva final (health, readiness, metrics, backup create, restore drill). `--staging` usa diretórios/unidades/chaves/domínio (`staging.<domínio>`) separados e nunca o banco de produção; `--prefix DIR` faz instalação rootless para teste local. Sem caddy instalado, o script avisa e o operador deve rodar `caddy validate` no servidor.
- **Observabilidade (`server/observability.mjs`, sem dependências)**: logs JSON estruturados no stdout/journal com redação de segredos por nome de campo; cada requisição registra método, rota normalizada, status e latência — nunca IP, corpo, cookie ou token. `GET /api/metrics` agrega por rota (contagens, 4xx/5xx, média/p50/p95/máximo) com teto de cardinalidade; o Caddy só o serve a partir de loopback (403 fora dele). `GET /api/health/ready` é readiness de verdade: `SELECT 1` + `quick_check` + `foreign_key_check`, disco livre (piso 500 MB, `READINESS_MIN_FREE_BYTES`), WAL (falha acima de 256 MB) e frescor de backup (consultivo: ausente/desatualizado é reportado, mas não gera 503). `GET /api/health` segue `{ok:true}`.
- **Backup operacional**: timer diário 03:00 + `ExecStartPost` de retenção (`npm run backup:prune`: mantém os 14 backups mais recentes, nunca apaga um com menos de 30 dias); `npm run backup:drill` (`scripts/restore-drill.mjs`) restaura o backup mais recente num diretório temporário segregado 0700, valida `integrity_check` + `foreign_key_check` e reporta usuários/empresas/versão de schema/idade do backup em JSON, sem tocar no banco vivo. **RPO 24 h** (backup diário 03:00), **RTO alvo 1 h** (restore drill + troca manual do banco com a API parada).
- **Ainda falta para produção real**: domínio + DNS + TLS + host de produção; offsite precisa de um remoto rclone real (`BACKUP_OFFSITE_REMOTE`); alertas (os endpoints existem, nenhum alertador está ligado); chaves MFA/backup ainda compartilham o mesmo `.env` no host (limitação conhecida da #66); sem rotação de chaves.

## Arquitetura esperada

- Build estático Vite em `dist/`, entregue pelo reverse proxy HTTPS (exemplo: Caddy).
- API Node.js em `127.0.0.1:8787`, **não exposta** diretamente à Internet.
- Banco SQLite WAL persistente e diretórios protegidos; serviço Node sob usuário do SO de privilégio mínimo.
- Browser + frontend + API na **mesma Origin**, com proxy `/api/*` para Node e fallback SPA das rotas `/superadmin/*`.

## Configuração (exemplo, exige adaptação)

1. Reservar domínio que você controla e configurar DNS/TLS. Revisar cabeçalhos do Caddy (CSP, HSTS, X-Frame-Options, Permissions/Referrer etc.).
2. `NODE_ENV=production`.
3. `APP_ORIGIN=https://DOMINIO_EXATO` sem barra final, e consistente com o browser.
4. `AUTH_HOST=127.0.0.1`, `AUTH_PORT=8787`, `AUTH_DATABASE_PATH` em local persistente protegido.
5. `AUTH_TRUSTED_PROXY_IP` **obrigatório**: literal do IP de origem do proxy que realmente encaminha e sobrescreve `X-Real-IP`. Se Caddy e Node estão no mesmo host via loopback, pode ser `127.0.0.1`; fora disso, medir conectividade antes.
6. `MFA_ENCRYPTION_KEY` aleatória válida com 64 hex, proveniente de storage seguro; **não trocar em atualização** sem plano de re-enrolamento MFA.
7. `BACKUP_ENCRYPTION_KEY` independente, cópia segura offline e separado de diretório de backups.
8. Compilar com `npm ci` + `npm run build`, rodar `npm test`, audit e E2E; não prosseguir se gates reais falharem.
9. Validar cookies `__Host-planora_session` com Secure, HttpOnly, Path=/, SameSite=Strict, não vazamento via JS; browser real com TLS/CSP.
10. Configurar start/stop supervisionados (exemplo: systemd), log/monitoramento e alerts. Não instalar exemplos `deploy/` em produção sem revisão.

## Banco, migração e rollback

- Fazer `backup:create`, validar com `backup:verify`, guardar cópia offsite **antes** de update de código/schema.
- Quando `backup:offsite` for configurado, o script exige que a comparação de bytes do Rclone indique o arquivo exato. Um relatório sem correspondência encerra com falha mesmo quando o Rclone retorna zero.
- A API aplica migrations aditivas até **schema_migrations v26** (pizzas v24, segurança v25, balcão/SSE v26) ao abrir DB. Testar upgrade em **cópia do arquivo** e conferir `PRAGMA integrity_check`, login, empresas, auditoria.
- Não reverter binário de aplicação com schema novo sem testar compatibilidade. Ter versão do código, banco e .env correspondentes ao rollback.
- Restauração: parar API, preservar DB atual, restaurar backup para **caminho novo**, validar, trocar manualmente com serviço parado e revalidar login. Nunca sobrescrever banco em uso.
- Backups online AES-256-GCM, agendamento diário 03:00, retenção (14 mais recentes, nunca abaixo de 30 dias) e restore drill segregado estão implementados e validados em instalação `--prefix` local. Envio offsite continua opt-in: só funciona depois de configurar o remoto rclone.

## Observabilidade

- Health `GET /api/health` faz `SELECT 1` no banco e responde `{ok:true}`.
- Readiness `GET /api/health/ready` (200/503): `SELECT 1` + `quick_check` + `foreign_key_check`, disco livre (piso 500 MB via `READINESS_MIN_FREE_BYTES`), tamanho do WAL (falha acima de 256 MB) e frescor do backup mais recente (consultivo). Em `/tmp` tmpfs de 512 MB o piso de disco dispara — para drills, aponte `TMPDIR` para um diretório persistente.
- Métricas `GET /api/metrics`: contagens por rota normalizada (UUIDs/IDs numéricos viram `:id`), erros 4xx/5xx e latência média/p50/p95/máxima a partir de buckets, com teto de cardinalidade. O Caddyfile só proxia esse endpoint a partir de loopback; nunca exponha a porta 8787.
- Logs estruturados JSON no stdout (journald em produção) com redação de segredos por nome de campo; linhas de requisição com método, rota, status e latência, sem IP, corpo, cookie ou token.
- Política de retenção/exclusão e LGPD: ver [LGPD.md](LGPD.md) (mínimo
  implementado: exportação, exclusão por anonimização e anonimização de
  cliente; DPO ainda não nomeado). Acesso a logs e tratamento de incidentes
  devem ser definidos.
- Proteger edge contra automação abusiva e validar rate limit sob reverse proxy real.
- Ainda pendente: alertador sobre esses sinais (disco, WAL, 5xx, backup ausente/desatualizado, TLS) e retenção/exportação de logs.

## Gates de go/no-go para produção

- [ ] Requisitos de produto/isolamento de dados atendidos para o público-alvo.
- [ ] CI (GitHub Actions, job `planora-quality`) da **HEAD final** executado e verde no SHA exato, ou `npm run ci:local` documentado com o SHA. CircleCI descontinuado em 05/12/2026 — não usar.
- [ ] Testes Node e Playwright recentes, acessibilidade e navegação em dispositivo real.
- [ ] Testes adversariais, carga, concorrência e revisão externa de segurança.
- [ ] TLS e headers validados no domínio final, cookie Secure e Origin exata.
- [ ] Backup offsite e restauração real comprovados com RPO/RTO definidos.
- [ ] Métricas, alertas, resposta a incidentes, proteção de logs/segredos.
- [ ] Reversão documentada e testada, mudança de schema auditada.

**Não liberar produção ou marcar merge concluído só com o sandbox.** A evidência de testes mais recente está em [HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md](HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md) e [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md); não comprova serviços externos, domínio ou banco real.

## Gate de produção reproduzível (novo)

A API em `NODE_ENV=production` agora **recusa `AUTH_HOST` diferente de `127.0.0.1` ou `::1`**. Este projeto documenta apenas a instalação com proxy HTTPS no mesmo host; nunca expor a porta 8787. O operador deve manter `/usr/bin/node` na versão 24 LTS ou ajustar o `ExecStart` da unidade, sem executar Node 26 da imagem de Playwright.

```bash
npm run test:production
# Somente DEPOIS de criar domínio HTTPS real, sem segredos nem mutações:
npm run smoke:production -- https://DOMINIO_CONTROLADO
```

Os **8 testes de produção** foram executados em Linux isolado; não houve smoke no domínio real. Cabeçalhos/cookies em TLS real, recuperação offsite, monitoramento, proteção da identidade dos convites e requisitos LGPD precisam de evidência antes de clientes. Os comandos exatos de operação estão no [relatório de preparação](PRODUCTION_READINESS_2026-11-17.md).

## Backup externo preparado, mas ainda não habilitado

O comando npm run backup:offsite cria uma cópia SQLite criptografada com
AES-256-GCM, valida a restauração local e envia apenas o arquivo cifrado para
BACKUP_OFFSITE_REMOTE por rclone copyto --immutable. Após o upload, executa
rclone check --download --one-way para comparar os bytes armazenados no remoto.
Falha no provedor ou diferença de conteúdo produz exit code diferente de zero.
O arquivo local é mantido para análise e uma futura política de retenção.

Antes da primeira execução é obrigatório instalar rclone no host privado,
configurar o remoto e guardar o segredo de rclone em
/etc/planora/rclone.conf (permissões root:planora 0640, com RCLONE_CONFIG
apontando para o arquivo). A variável BACKUP_OFFSITE_REMOTE usa o formato
remoto:caminho. BACKUP_DIRECTORY deve ser /var/lib/planora/backups.
Guardar uma cópia offline da chave BACKUP_ENCRYPTION_KEY; jamais alterar ou
perder essa chave sem planejamento de recuperação.

As unidades deploy/planora-offsite-backup.service e .timer são templates.
O timer NÃO é habilitado automaticamente. No host escolhido, depois de
instalar as unidades e executar systemctl daemon-reload, iniciar manualmente
o serviço, conferir journalctl e ensaiar restauração em outro host. Só depois
habilitar o timer. Configurar alertas para erros de systemd e retenção.
O teste automatizado usa armazenamento remoto simulado e NÃO prova upload
externo, TLS, domínio ou recuperação em outro provedor real.
