# Segunda auditoria do Planora — 16/11/2026

Base auditada: main 3f616047. Correções propostas nesta branch: fix/audit-hardening-superadmin-20261116.

## Entregas implementadas em código

1. Cadastro idempotente: a UI envia UUID de tentativa, reenvio consistente retorna 200; payload divergente gera 409. Chave/fingerprint persistidos no banco e migração aditiva.
2. Cadastro versus operação: defaults persistentes de pt-BR, BRL e America/Sao_Paulo. Campo `setup_status` permanece `not_configured`. O status administrativo `active` **não significa operação Food pronta**.
3. Auditoria: status anterior e novo em `details_json`; atividade recente do dashboard consulta eventos reais, não somente empresas recém-cadastradas.
4. Proxy: modo produção falha ao iniciar sem `AUTH_TRUSTED_PROXY_IP` explícito; revisão das instruções Caddy.
5. MFA: tela opcional com QR gerado localmente (biblioteca QR MIT incluída no projeto), confirmação TOTP, códigos de recuperação, rotação/desativação de fator e troca de senha.
6. Navegação: URLs para visão geral, empresas e segurança, histórico do navegador e busca do dashboard explicitamente limitada aos recentes.
7. Visual: superfícies brancas, saudação e CTA, status de configuração à vista, prevenção do atalho Ctrl+K sobre diálogos e campos ativos.
8. Testes: novas asserções HTTP, SQLite e proxy; cenários E2E para URLs e início de configuração MFA. Testes de código-fonte são complementares, não substituem QA real.

## Limites e riscos

- O repositório ainda não possui módulos operacionais multitenant; nenhuma empresa criada fica pronta para PDV, mesas, comandas ou estoque.
- O workflow GitHub Actions na main 3f616047 falhou com jobs que não disponibilizaram logs executáveis pelo conector. A causa deve ser diagnosticada na conta/runner, sem pressupor que seja código.
- **Não afirmar homologação** até npm ci, npm test, npm run build, npm audit e Playwright passarem no SHA desta branch, com evidência de steps.
- Realizar teste de atualização de banco real após backup verificado e teste de restauração.
- Não houve homologação em dispositivos reais, pentest, cobrança, integração WhatsApp nem deploy HTTPS nesta rodada.
- A biblioteca vendorizada `src/lib/qrcode.js` é de Kazuhiko Arase (MIT) e não contata servidores externos.
