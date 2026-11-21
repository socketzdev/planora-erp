# Deployment e homologação: NÃO liberado para produção

A aplicação atual entrega a fundação administrativa do Superadmin, ainda **não homologada para clientes reais**. O ambiente Linux local passou pela bateria de segurança e pelos novos testes de configuração de produção (**8/8 PASS**), mas o domínio/servidor HTTPS, monitoramento e backup offsite **não foram implantados**. Os arquivos `deploy/Caddyfile.example`, `deploy/planora-api.service`, `deploy/planora-backup.service/.timer` e `deploy/planora.env.production.example` são **modelos**, não prova de deploy. Consulte [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md) para o plano de liberação e blockers.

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
- A API aplica migrations aditivas até **schema_migrations v9** ao abrir DB. Testar upgrade em **cópia do arquivo** e conferir `PRAGMA integrity_check`, login, empresas, auditoria.
- Não reverter binário de aplicação com schema novo sem testar compatibilidade. Ter versão do código, banco e .env correspondentes ao rollback.
- Restauração: parar API, preservar DB atual, restaurar backup para **caminho novo**, validar, trocar manualmente com serviço parado e revalidar login. Nunca sobrescrever banco em uso.
- Backups online AES-256-GCM e restore utilitário estão implementados, porém **agendamento, envio offsite e restore drill ainda não habilitados** apenas por haver scripts.

## Observabilidade e metas operacionais pendentes

- Health `GET /api/health` faz `SELECT 1` no banco; não valida TLS, fila, espaço de disco, offsite, restore ou carga.
- Monitorar disponibilidade, latências por endpoint, contadores 4xx/5xx, autenticação/429, DB/WAL, backups e espaço em disco.
- Política de retenção/exclusão e LGPD, acesso a logs e tratamento de incidentes devem ser definidos.
- Proteger edge contra automação abusiva e validar rate limit sob reverse proxy real.

## Gates de go/no-go para produção

- [ ] Requisitos de produto/isolamento de dados atendidos para o público-alvo.
- [ ] CircleCI da **HEAD final** executado e verde com resultados JUnit; a primeira execução verde foi em commit anterior, e o GitHub Actions não consegue executar steps.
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
