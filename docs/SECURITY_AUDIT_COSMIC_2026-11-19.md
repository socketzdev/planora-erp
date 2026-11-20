# Auditoria adversarial e correções do Planora • 19/11/2026

**Branch:** `fix/planora-deep-audit-20261119`, construída sobre `feat/platform-admin-invitations-shadcn-20261119` (**PR #131**). Dependências: **PR #129 → PR #130 → PR #131 → PR da auditoria**. Não aplicada à `main`, banco real ou ambiente de produção.

## Metodologia

1. Inspeção de rotas HTTP, autenticação e MFA, papéis globais `owner/admin/viewer`, criação/consumo de convites, persistência SQLite e retenção, WhatsApp OTP, bloqueios e CI.
2. Testes adversariais escritos antes de alterar implementação, executados sobre a PR #131 original. Os **dez cenários abaixo falharam** com a condição insegura que procuravam detectar; depois de cada correção passaram.
3. QA de regressão em sandbox Node.js 24, SQLite nativo, TypeScript/Vite, Playwright e scripts de produção/stress/recovery. Testes sem credenciais reais ou banco real.

## Achados reais e correções

| Impacto | Falha reproduzida | Correção |
| --- | --- | --- |
| **Alta** | Link emitido por owner volta a ficar válido após rebaixamento e posterior restauração do cargo | Revogação real dos convites pendentes na **mesma transação** que reduz cargo |
| **Alta** | Link de owner revogado volta a ficar válido quando acesso de plataforma é concedido novamente | Revogação transacional na retirada do acesso; recuperações via CLI revogam também |
| **Alta** | Um link de convite para owner continua existente após destinatário receber acesso direto e depois perdê-lo | Promoção/revogação direta invalida convites pendentes **destinados à conta** |
| **Alta** | Convites antigos sobrevivem ao encerramento de **todas** as sessões do proprietário | `/api/auth/logout-all` também invalida convites que o owner ainda tem pendentes |
| **Alta** | Links emitidos antes de uma troca de senha continuam válidos depois da rotação | `/api/auth/change-password` e recuperação CLI cancelam convites pendentes na transação |
| **Alta** | Ativação de MFA não revogava links emitidos com segurança anterior | `/api/auth/mfa/confirm` invalida os convites do proprietário |
| **Alta** | Desabilitar MFA deixava convites pendentes intactos | Desabilitação autenticada e recuperação CLI invalidam convites do proprietário |
| **Alta** | Alterar códigos de recuperação do MFA mantinha os convites antigos utilizáveis | `/api/auth/mfa/recovery/rotate` cancela convites do proprietário |
| **Média** | Auditoria perde e-mail de destino após limpeza do convite expirado: exibe 'Conta excluída' | Resposta de auditoria usa e-mail preservado nos metadados históricos do evento |
| **Média** | Limpeza do módulo de WhatsApp (15 min) apaga os contadores da janela de convite (60 min) | Retenção da tabela compartilhada pelo maior período: 60 min, sem mudar política de login de 15 min |

Observações: o par rebaixamento/restauração e revogação/reconcessão foi reproduzido separadamente. Autorização sempre depende do servidor; os controles da interface são apenas complementares. Invalidação é transacional. Auditoria de revogações automáticas registra remetente, destinatário, função e motivo sem token bruto, código OTP ou senha. Recuperações pelo operador CLI registram evento agregado no `auth_audit`; o identificador individual do operador do SO não é registrado pela aplicação.

### Arquivos modificados

- `server/platform-invitations.mjs`: funções de invalidação transacional por emissor/destinatário.
- `server/platform-team.mjs`: perda de função, revogação de acesso, grant direto e fallback do histórico.
- `server/app.mjs`: operações sensíveis de senha, sessão e MFA invalidam convites pendentes.
- `server/cli.mjs`: caminho offline também invalida convites quando papel e credenciais mudam.
- `server/whatsapp.mjs`: limpeza dos limites compartilhados respeita o período maior.
- `tests/platform-deep-audit.test.mjs`: **10 testes de regressão** que falharam antes das correções e passaram após.

## Verificações realizadas

| Validação | Resultado |
| --- | --- |
| Novos testes de falhas `node --test tests/platform-deep-audit.test.mjs` | **10/10 PASS**, após testes RED anteriores |
| `npm test` | **PASS, exit 0**, confirmado também em segunda sessão isolada |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:recovery` | **4/4 PASS** |
| `npm run test:stress` | **7/7 PASS**, runner declara 1.300.000 verificações determinísticas |
| `npm run build` | **PASS**, TypeScript/Vite |
| `npm run lint` | **PASS** |
| `npm audit --audit-level=moderate` | **PASS**, sem vulnerabilidades detectadas |
| `CI=true npx playwright test --workers=2` | **47/47 PASS** (segunda execução completa; exit 0) |
| `CI=true npm run test:compat` | **4/4 PASS** (nova sessão isolada; Chromium desktop, Firefox, WebKit e Chromium mobile) |

## Portas de produção ainda fechadas

- CircleCI **não confirmado verde no SHA exato**. `main` não foi alterada, merges não executados.
- Não foram executados testes contra Meta WhatsApp Cloud API real, nem testado o template de autenticação final e sua entregabilidade.
- Não foram executados testes de restauração offsite em ambiente operacional, TLS/infra de produção, observabilidade 24h, revisão humana externa ou pentest independente.
- Não é garantia de ausência total de vulnerabilidades. O sistema de convites segue aguardando verificação de identidade operacional do proprietário sobre e-mail e WhatsApp do destinatário. Posse do telefone não comprova titularidade de e-mail.
- Evitar usar tokens anteriormente expostos em chat. Revogá-los e gerar novos em cofres de segredos; nunca salvar valores em commits, logs ou prompts.

Conclusão técnica: as falhas reproduzidas foram fechadas em **branch de revisão**, com teste que evita regressão; ainda não há evidência suficiente para afirmar homologação de produção.
