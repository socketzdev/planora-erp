# Deployment e homologação: NÃO liberado para produção

A aplicação atual é um **beta local do Superadmin** e não um ERP multitenant operacional. Este guia registra o desenho de instalação; `deploy/Caddyfile.example` e `.service/.timer` são **exemplos**, não infraestrutura implantada ou testada em domínio real.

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
- A API aplica migrations aditivas até **schema_migrations v3** ao abrir DB. Testar upgrade em **cópia do arquivo** e conferir `PRAGMA integrity_check`, login, empresas, auditoria.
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
- [ ] CI do GitHub **executou jobs** e está verde no SHA; atualmente runner não alocado.
- [ ] Testes Node e Playwright recentes, acessibilidade e navegação em dispositivo real.
- [ ] Testes adversariais, carga, concorrência e revisão externa de segurança.
- [ ] TLS e headers validados no domínio final, cookie Secure e Origin exata.
- [ ] Backup offsite e restauração real comprovados com RPO/RTO definidos.
- [ ] Métricas, alertas, resposta a incidentes, proteção de logs/segredos.
- [ ] Reversão documentada e testada, mudança de schema auditada.

**Nenhuma dessas condições de produção foi declarada cumprida pelo merge do PR #122.** A evidência de 33 testes Node/4 E2E é do ambiente isolado, não do domínio final.
