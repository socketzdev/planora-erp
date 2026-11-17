# Planora: preparação, homologação e gates de produção (17/11/2026)

## Fechamento de Superadmin: QA e identidade por convite (17/11/2026)

A branch da PR #127 passou por uma nova revisão com as skills de React/Vercel, Apple Design e design engineering. Correção `9f8dedf`: bloqueio em produção para cadastros novos apenas pela posse do link de convite, mantendo contas existentes autenticadas; contrato `selfRegistrationAllowed` e orientação visual. Foi verificado em sandbox Node24: 55/55 testes Node presentes na cópia, build TypeScript/Vite PASS (2.096 módulos), 42/42 E2E Chromium, audit de deps produção 0 vulnerabilidades reportadas, produção 8/8, stress 7/7, recovery 4/4. Há também correção do breadcrumb de Relatórios com novo E2E. **Não extrapolar contagens da cópia parcial para o conjunto inteiro do repositório, nem confundir com CI remoto.** GitHub Actions run `44149476494` falhou em dois jobs sem etapas; CircleCI atual ainda não pôde ser verificado. Consulte [RELEASE_GATE_SUPERADMIN_2026-11-17.md](RELEASE_GATE_SUPERADMIN_2026-11-17.md). **NO-GO em produção e nenhuma operação Food implementada.**

> **Veredito atual: NO-GO para clientes reais.** Fundamentos de segurança e infraestrutura foram testados em sandbox, mas não há domínio HTTPS de produção, servidor de aplicação monitorado ou cópia externa de backup comprovados. A PR #127 continua sem merge em `main` enquanto o CircleCI da HEAD não for confirmado.

## Atualização de homologação integral (17/11/2026)

O commit `6a0de7cd881b9719c995ceef6baff8b0385b0af3` passou 67/67 Node, 43/43 E2E, 4/4 browsers, 8/8 configurações de produção, 7/7 stress e 4/4 recovery, build PASS e auditoria de dependências de produção 0 vulnerabilidades reportadas. Código/testes/recursos verificados por 149 hashes. Corrigidas races de scrypt/sessão e TOCTOU de backup. Consulte [HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md). **O veredito segue NO-GO para clientes reais**: o GitHub Actions falhou sem executar steps no SHA testado; CircleCI da HEAD, domínio TLS, backup offsite, monitoramento e confirmação de identidade de convites ainda não estão verificados.

## Evidência da rodada atual

- Teste `npm run test:production`: **8/8 PASS** em Vercel Sandbox Ubuntu, Node **24.22.3**, dados e servidor locais descartáveis.
- Cinco testes HTTP/configuração de produção: `readConfig` rejeita origem HTTP, proxy inválido e bind externo; valida-se aceitação de `X-Real-IP` apenas do proxy confiável, cookies `__Host-` com `Secure` e `HttpOnly`, CSP, HSTS, `Cache-Control: no-store`, Origin exata e API anônima 401.
- Três testes estáticos de exemplos de implantação: Caddy serve UI/API na mesma origem TLS com proteção contra frame e proxy para loopback; systemd exige usuário `planora`, diretório persistente e privilégio mínimo; backup possui serviço/timer. **Testes de template não equivalem a serviços instalados**.
- O verificador `npm run smoke:production -- https://dominio-real` foi exercitado com respostas HTTP simuladas e valida três GETs sem credenciais ou mutações. **Não foi executado em domínio real**.
- A suíte ampliada anterior, no commit funcional `638f12b6ec51ccffd0b362bc0cf903c3ca6a4267`, passou **60/60 Node, 39/39 E2E Playwright, 4/4 compatibilidade de navegador, 4/4 recovery e 1.300.000 verificações determinísticas**; ver [HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md](HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md).
- O usuário confirmou em captura que o CircleCI executou com sucesso em `9a49d701cd`. **Nenhum acesso aos logs/status privados da HEAD mais recente foi obtido**. O GitHub Actions anterior segue falhando antes dos steps. A PR #127 ainda não foi integrada.
- Inspeção dos projetos Vercel conectados mostrou o projeto `planora-ci-validation` e previews de versões anteriores. **Nenhum deploy identificado da HEAD atual como produção**, portanto não usar o domínio de preview como prova de homologação real.

## Topologia recomendada (somente referência; NÃO implantada)

```text
Navegador HTTPS
    |
    v
DNS + Caddy 443/TLS (mesma origem; /api/*)
    |                             |
    | arquivos estáticos         +--> Node 24 API 127.0.0.1:8787
    v                                     |
/srv/planora/dist                          +--> /var/lib/planora/planora.sqlite (SQLite WAL)
                                          |
                     backup local cifrado /srv/planora/backups
                                          |
                     offsite separado + restauração periódica (PENDENTE)
```

Arquivos fornecidos:
- [`deploy/Caddyfile.example`](../deploy/Caddyfile.example): reverse proxy TLS, CSP, HSTS, static SPA.
- [`deploy/planora-api.service`](../deploy/planora-api.service): serviço systemd com `User=planora`, `ProtectSystem=strict`, `NoNewPrivileges`, `StateDirectory=planora`, permissões restritas.
- [`deploy/planora.env.production.example`](../deploy/planora.env.production.example): **somente placeholders**, nunca inclui chaves reais.
- [`deploy/planora-backup.service`](../deploy/planora-backup.service) + [`.timer`](../deploy/planora-backup.timer): modelos de agendamento local, não fazem upload externo.
- [`scripts/production-smoke.mjs`](../scripts/production-smoke.mjs): teste de segurança HTTP/HTTPS somente leitura.
- `server/config.mjs`: no modo produção, exige origem HTTPS, IP de proxy literal, segredo MFA válido e **bind local de API** (`127.0.0.1` ou `::1`).

## Procedimento de instalação em servidor próprio, quando houver domínio e host

**Não executar em máquina de terceiros nem em produção sem operador responsável, acesso autorizado e janela de manutenção.** O guia assume um host Linux com proxy Caddy na mesma máquina da API. Uma arquitetura distribuída exigirá outro desenho explícito.

1. Preparar host Linux atualizado, usuário de serviço `planora` sem login interativo e Node.js **24 LTS**. Confirmar `/usr/bin/node --version` = v24.x ou ajustar o caminho do `ExecStart` no serviço. Instalar Caddy com repositório oficial da distribuição; configurar DNS/domínio sob controle do operador e regras de firewall só para 80/443, nunca 8787.
2. Criar diretórios restritos:
   - `/srv/planora`: arquivos de aplicação revisados, **sem chave secreta no Git**.
   - `/var/lib/planora`: diretório persistente, proprietário `planora`, modo 0700.
   - `/srv/planora/backups`: proprietário `planora`, modo 0700; preferir volume separado.
   - `/etc/planora`: root, modo 0700, arquivo `planora.env` root:root 0600.
3. Obter release/commit exato aprovado, `npm ci`, `npm run build`, sem misturar versões de branch. Guardar SHA anterior e plano de rollback. **Nunca apontar Playwright de teste para banco real**.
4. Configurar `/etc/planora/planora.env` (sem publicar o conteúdo): `NODE_ENV=production`, `APP_ORIGIN=https://DOMINIO` exato, `AUTH_HOST=127.0.0.1`, `AUTH_PORT=8787`, `AUTH_DATABASE_PATH=/var/lib/planora/planora.sqlite`, `AUTH_TRUSTED_PROXY_IP=127.0.0.1`, `MFA_ENCRYPTION_KEY` e `BACKUP_ENCRYPTION_KEY` **diferentes**, geradas criptograficamente e mantidas em cofre independente.
5. Instalar o template `planora-api.service` em systemd após conferir o caminho do Node e permissões, `systemctl daemon-reload`, habilitar e verificar serviço. Não publicar porta 8787.
6. Configurar Caddy com `PLANORA_DOMAIN` real, `root=/srv/planora/dist`, `/api/*` apontando ao loopback e sobrescrita de `X-Real-IP`. Validar config com `caddy validate`; obter certificado TLS confiável; conferir renovação automática.
7. Executar no ambiente de teste isolado `npm run test:production` e, no domínio real quando houver, `npm run smoke:production -- https://DOMINIO`. O smoke exige HTTPS, HSTS mínimo de um ano, CSP anti-frame, health 200 e auth/me anônimo 401. O cookie `Secure`/`HttpOnly` é verificado pelos testes isolados; sua validação no navegador com TLS real ainda está pendente. **Não cria nem altera registros**.
8. Preparar a chave de backup fora do servidor. Habilitar `planora-backup.timer` só após verificar escrita/permite, retenção e envio offsite. Executar `npm run backup:verify -- arquivo.encrypted` e `npm run backup:restore -- arquivo.encrypted /caminho/novo.sqlite`; conferir integridade/FK, contagens e login em **ambiente segregado**. Nunca sobrescrever DB em uso.
9. Validar monitoramento/alertas (disco, WAL, backup, erros 5xx e 429, disponibilidade, expiração TLS) e plano de incidentes; carregar sob usuários simultâneos no ambiente representativo; efetuar auditoria de segurança independente, acessibilidade e revisão LGPD antes de atender clientes.

## Checklist gate de produção

- [x] Fundação de Superadmin com autenticação, MFA, RBAC e isolamento testados **em ambiente descartável**.
- [x] Modelo de topologia HTTPS/proxy e service unit de privilégios mínimos versionados.
- [x] Configuração de produção e teste de resposta `__Host-`, HSTS, Origin e proxy: **8/8 PASS**.
- [x] Smoke HTTPS automatizado preparado **sem mutações**.
- [ ] CircleCI **na HEAD final** comprovadamente Success e revisão/merge na `main` sem contornar proteções.
- [ ] Domínio HTTPS e Caddy reais, autenticação e cookie testados no navegador no ambiente hospedado.
- [ ] Serviço Node24 e DB WAL em volume persistente com firewall e configuração secreta segura realmente instalados.
- [ ] Backup cifrado verificado **offsite** e restore drill documentado em ambiente isolado com dados representativos.
- [ ] Monitoramento/alertas, proteção de acesso, gestão de segredos, runbook e plano de rollback exercitados.
- [ ] Teste de carga multiusuário/rede, revisão WCAG/tecnologia assistiva e pentest independente.
- [ ] Regras para convite: posse do link **não comprova propriedade do endereço de e-mail**, exigir mecanismo de verificação/controle de identidade antes de onboarding público.
- [ ] Política de dados/LGPD e contratos exigíveis definidos por responsável jurídico/operacional.

**Resultado:** preparação técnica e testes automatizados de modo produção concluídos; **homologação de produção real bloqueada** por ausência de infraestrutura, identidade de domínio e CI remoto verificável. Nenhuma credencial foi criada, nenhuma porta publicada e nenhum cliente real afetado.
