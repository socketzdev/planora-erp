# Segunda auditoria do Planora — 16/11/2026

> **SNAPSHOT DA AUDITORIA ANTERIOR AO MERGE.** As correções dessa branch foram integradas pela PR #122 na `main` como `fd9dff4bb1492d9bac392a3601bfc78f8cfecc45` em 16/11/2026. Os resultados de testes são da branch auditada em sandbox isolado. O CI da `main` permaneceu falhando sem runner. Para estado atual leia [AI_HANDOFF.md](AI_HANDOFF.md), [TESTING.md](TESTING.md) e [ROADMAP.md](ROADMAP.md).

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

## Verificação independente de 16/11/2026 (branch auditada)

Foram transferidos os arquivos necessários da branch para um sandbox efêmero isolado (Vercel Sandbox, Ubuntu 26.04, Node 24.22.3). Não foi empregado banco real, chave real ou ambiente publicado.

| Comando | Resultado |
|---|---|
| `npm ci --no-audit --no-fund` | Aprovado, 521 pacotes instalados |
| `npm run build` | Aprovado, TypeScript + Vite, 2.086 módulos |
| `npm test` | 33 testes aprovados, zero falhas |
| `npm audit --omit=dev --audit-level=high` | Zero vulnerabilidades reportadas |
| `npm run test:e2e` | 4 cenários Playwright/Chromium aprovados, zero falhas |

O teste de auditoria intermitente foi corrigido garantindo carimbo cronológico monotônico para eventos sucessivos no mesmo milissegundo. O teste estático de navegação foi atualizado para o fluxo por URL. O teste E2E corrigiu a localização exata do status `Ativa`, evitando colisão com o botão `Desativar`.

**GitHub Actions continua falhando antes de executar etapas:** execução `43841563455` registrou os dois jobs como `failure` após cerca de 3 segundos, com `runner_id=0`, `runner_name=""` e `steps=[]`. Isto não é evidência de falha do código; o runner sequer foi alocado. Verificar na conta/repositório permissões de Actions, runners hospedados, uso/limites de minutos e situação de cobrança. **Não marcar CI como verde ou contornar esse gate configurando um falso sucesso**.

O teste E2E verifica o início da inscrição com QR local, mas **não** completa a ativação do TOTP via navegador; a API MFA é testada na suíte HTTP/SQLite. Nenhuma revisão independente ou homologação em dispositivo físico foi executada.
