# Planora: liberação operacional e bloqueios reais (19/11/2026)

## Escopo aprovado nesta PR

Fundação Superadmin, autenticação MFA, WhatsApp OTP (fila cifrada),
provisionamento de empresas, equipes e convites, backup local/offsite opcional
e CI CircleCI. **Não inclui Planora Food operacional nem faturamento**.

## QA do commit de código

Código: ecafb0786c9315963975f79916321c1a4d5c64e3.
Sandbox isolado Node 24.22.3, seleção de 142/142 blobs iguais ao GitHub.
Todos os comandos executados e aprovados:
- npm test: 97/97
- npm run test:production: 9/9
- npm run test:stress: 7/7, cenários determinísticos
- npm run test:recovery: 4/4
- npm run lint: aprovado
- npm run build: aprovado
- npm audit --audit-level=moderate: 0 alertas
- CI=true npm run test:e2e: 45/45 Chromium
- CI=true npm run test:compat: 4/4 (Chromium/Firefox/WebKit/mobile)

Backup offsite: três testes com remoto simulado (cópia cifrada, restauração,
verificação obrigatória e falhas). CircleCI: três testes com API simulada para
validar SHA, workflow e job. Testes isolados **não comprovam** integração real.

## Bloqueios verificados

- A PR #127 está aberta; main ainda é a versão antiga, sem estas correções.
- GitHub retornou HTTP 403 para consulta de status do commit. Não foi possível
  consultar o histórico privado de CircleCI com os conectores disponíveis.
- O projeto Vercel planora-ci-validation é um sandbox sem deploy, domínio
  ou variáveis de produção; não há um site Planora publicado ali.
- Não existe configuração Meta real acessível neste projeto Vercel. Não houve
  teste de template oficial aprovado ou de mensagem recebida em celular.
- Não foi fornecido um host com armazenamento SQLite persistente, domínio DNS,
  certificados TLS e volume externo sob controle do operador.
- Backup rclone real, agendamento, alertas e restore em host separado não
  foram ativados ou validados. As unidades são templates, não serviços ativos.
- Não foi possível gerenciar regras de proteção de main pelo conector GitHub.

## Checklist obrigatório de release

1. Revisar a PR #127 e documentar aprovação técnica independente.
2. No CircleCI, confirmar o status **para o SHA exato da PR**, workflow
   planora-ci, job planora-quality. Opcional: rodar o script read-only
   npm run ci:verify-remote -- SHA_COMPLETO em terminal privado com
   CIRCLECI_TOKEN, CIRCLECI_PROJECT_SLUG e CIRCLECI_BRANCH.
3. Configurar a proteção de main com revisão e o status REAL do CircleCI
   como checks obrigatórios; não usar o workflow antigo do GitHub Actions.
4. Provisionar um servidor Linux controlado com Node 24 LTS persistente,
   usuário planora, volume /var/lib/planora, proxy HTTPS Caddy e DNS próprio.
   Não usar Vercel Functions efêmeras para o SQLite em arquivo local.
5. Configurar /etc/planora/planora.env protegido (modo 0600):
   APP_ORIGIN https exata, AUTH_TRUSTED_PROXY_IP, MFA_ENCRYPTION_KEY,
   BACKUP_ENCRYPTION_KEY e BACKUP_DIRECTORY. Nunca colocar segredos no Git.
6. Criar a conta empresarial remetente Meta, token e template AUTHENTICATION
   aprovado. Inserir WhatsApp secrets somente no backend. Testar recebimento
   real, MFA e desvinculação em aparelhos e contas autorizados.
7. Configurar armazenamento externo, instalar rclone e testar o comando
   npm run backup:offsite com BACKUP_OFFSITE_REMOTE e RCLONE_CONFIG válidos.
   Restaurar uma cópia baixada do remoto em outro host, inspecionar
   integridade e validar a recuperação da aplicação.
8. Somente depois de um teste manual bem sucedido, habilitar os timers
   planora-backup.timer e planora-offsite-backup.timer. Configurar alertas
   de execução, erros de envio, falta de espaço e validade do último backup.
9. Executar npm run smoke:production -- https://DOMINIO em HTTPS real;
   confirmar autenticação, cabeçalhos, TLS, CSP, WAF, LGPD, privacidade e
   respostas a incidentes. Executar testes de carga e teste adversarial
   independente antes de inserir clientes reais.
10. Publicar após revisão, CI remoto verde e plano de rollback ensaiado;
    manter main intocada enquanto houver bloqueios.

## Fontes técnicas

- CircleCI v2 API: https://circleci.com/docs/api/v2/
- Meta templates AUTHENTICATION: https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm
- rclone copyto: https://rclone.org/commands/rclone_copyto/
- rclone check --download: https://rclone.org/commands/rclone_check/
- SQLite WAL: https://sqlite.org/wal.html
