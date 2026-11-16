# Deploy e requisitos

Arquitetura atual: servidor único com Node.js, SQLite WAL e frontend estático do Vite. Não representa plataforma multitenant pronta para produção.

## HTTPS e reverse proxy

O arquivo deploy/Caddyfile.example traz uma referência de Caddy com TLS, entrega de dist, proxy /api para loopback, CSP, HSTS, X-Frame-Options, Referrer-Policy e X-Content-Type-Options.

1. Configure PLANORA_DOMAIN para um domínio público que controle.
2. Defina NODE_ENV=production, APP_ORIGIN=https://dominio-exato sem barra final, AUTH_HOST=127.0.0.1 e AUTH_TRUSTED_PROXY_IP=127.0.0.1 **somente se** o Caddy estiver na mesma máquina e usar loopback.
3. Ajuste /srv/planora/dist e execute o serviço Node como usuário restrito.
4. Nunca aceite X-Real-IP não sobrescrito pelo proxy; a API só confia no IP explicitamente configurado. O servidor recusa iniciar em produção sem AUTH_TRUSTED_PROXY_IP.
5. Sirva frontend e API na mesma origem HTTPS. Teste cookies __Host-planora_session (Secure, HttpOnly, SameSite=Strict) e CSP em navegador real.

A configuração é um exemplo, não foi homologada em domínio real.

## Banco, backup e observabilidade

- SQLite tem WAL, foreign keys, índices para listagem e controle de schema_migrations. Faça backup antes de atualizar: a migração v3 acrescenta colunas de idempotência, status de setup, settings e metadados de auditoria.
- npm run backup:setup cria chave separada da MFA; npm run backup:create cria snapshot online criptografado com validação.
- npm run backup:verify e npm run backup:restore validam/descompactam cópia em caminho novo.
- Configure periodicidade, offsite, retenção, restore drill, alertas de backup, disco e desempenho.
- Observe DB/WAL, latência, memória, taxa de erros, tentativas bloqueadas, logs de auditoria e status de /api/health.
- Revise permissões do diretório de backup, arquivos temporários e segredos.

## Condições obrigatórias

Testes e build aprovados, browser E2E real, npm audit/SCA, checks do CI efetivamente executados, TLS/proxy, cópias offsite e restauração comprovadas, testes de concorrência e revisão independente de segurança. Não liberar em produção antes de validar essas etapas na infraestrutura final.
