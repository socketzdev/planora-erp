## CI remoto da nova HEAD, verificado por API GitHub (17/11/2026)

A HEAD `66d3b4e62ad4689cfc85bca58ba3ee831741118d` concluiu o workflow GitHub Actions **failure**, run [44157779140](https://github.com/socketzdev/planora-erp/actions/runs/44157779140). Os jobs `API, SQLite, TypeScript and bundle` e `Browser E2E - Chromium` retornaram failure, **ambos com 0 etapas** conforme endpoint de steps. Isso confirma falta de execução efetiva dos testes naquele runner; não prova falha do código nem resolve o motivo administrativo de startup. O status privado do CircleCI para a HEAD permanece inacessível ao conector GitHub (**403**). Não marcar qualquer check remoto como verde.

## Ajuste técnico de retenção e regressão (17/11/2026)

- **Implementado:** limpeza de convites 30 dias após expiração, tanto em manutenção normal de auth como durante criação de convites autorizados. Eventos `tenant_audit` mantidos. Códigos: `server/store.mjs`, `server/team.mjs`; cobertura: `tests/invitation-retention.test.mjs` (2 casos).
- **Evidência nova:** `node --test tests/team.test.mjs tests/api.test.mjs tests/provisioning.test.mjs tests/invitation-retention.test.mjs tests/production/invite-identity.test.mjs`: **21/21 PASS**, Node **v24.22.3**, sandbox de QA Linux isolado com versões atuais desses arquivos. Esse teste focal **não** representa o `npm test` completo, build, Playwright ou CircleCI na nova HEAD.
- **Limitação:** o sandbox encerrou antes da tentativa de executar todas as outras famílias Node; reexecutar suíte integral na CI da HEAD. O corte de 30 dias é política técnica provisória para convites vencidos, **não substitui** inventário e aprovação de retenção/eliminação LGPD.

# Superadmin | release gate e pendências ordenadas (17/11/2026)

> **Estado: fundação funcional em QA; NÃO liberado em produção.** Documento de execução atualizado após o teste adicional de convites. A PR #127 permanece a fonte de verdade. Esta etapa NÃO inclui Planora Food operacional.

## Skills e referências analisadas

- Skill instalada `skills://plugins/vercel/deployments-cicd/skill.md`: diferença entre QA, deployment preview, ambiente de produção, promoção de build e status dos checks; segredos devem ser configurados pelo operador no provedor, nunca enviados em logs ou repositório.
- Skill instalada `skills://plugins/vercel/auth/skill.md`: proteção de sessões/rotas e identidade; exemplos Next.js não são transplantáveis diretamente para o backend HTTP próprio Node/SQLite do Planora.
- Guias oficiais Playwright Docker e imagens no Microsoft Artifact Registry: tag `mcr.microsoft.com/playwright:v1.65.1-noble` existe no catálogo; corrigir falha de CI de runner não exige trocar aleatoriamente o navegador ou pular testes.
- GitHub Actions billing/troubleshooting: job com zero steps indica que o executor não iniciou; investigar quota, spending limit, autenticação/billing e configurações de Actions. A causa precisa ser confirmada na conta, nunca inferida só do YAML.

## Inventário do Superadmin de fato implementado

| Área | Estado | Critério |
|---|---|---|
| Dashboard com métricas administrativas do SQLite | Implementado e testado em sandbox | Não confundir métricas de cadastro com faturamento |
| CRUD administrativo de empresas, filtro/CSV, status/histórico | Implementado e testado em sandbox | Auditado e restrito à role global |
| Provisionamento técnico idempotente de empresa | Implementado e testado em sandbox | Workspace vazio; NÃO inicia restaurante |
| Membros, cargos, convites revogáveis, proteção do último owner | Implementado e testado em sandbox | Isolamento por empresa e vínculos revalidados |
| Senha, sessão, TOTP opcional, recuperação e revogação | Implementado e testado em sandbox | Correções de race entre scrypt e revogação documentadas |
| Backup/restore cifrado via CLI | Implementado e testado em sandbox | Não há offsite e restore de cliente real verificados |
| Cadastro de novo usuário por convite em produção | Intencionalmente BLOQUEADO | Sem prova independente de identidade/e-mail, não liberar por simples posse do link |
| Planos, billing, receita real, cobrança | NÃO IMPLEMENTADO | Precisa projeto próprio; nunca exibir valores falsos |
| Login/OTP WhatsApp, agente Gemini e integrações automáticas | NÃO IMPLEMENTADO | Click-to-chat WhatsApp é somente link manual |
| Planora Food operacional | FORA DE ESCOPO | Não criar mesas, pedidos, PDV, cozinha, impressão |

## Evidência por versão (não extrapolar)

1. Snapshot funcional `6a0de7cd881b9719c995ceef6baff8b0385b0af3`: QA integral no Ubuntu isolado com Node 24.22.3: **67/67 testes Node**, **43/43 Playwright Chromium**, **4/4 compatibilidade**, **8/8 produção simulada**, **7/7 stress determinístico**, **4/4 recovery**, build e audit produção PASS. Evidências em `HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md`.
2. Novo teste `tests/production/invite-identity.test.mjs`, acrescentado na branch após esse snapshot: **1/1 PASS** em segundo sandbox Linux usando **Node v24.22.3**, backend HTTP verdadeiro e SQLite em memória. Verifica recusa 403 de cadastro sem identidade em produção, prévia `selfRegistrationAllowed=false`, não criação/consumo do convite, proteção de Origin, recusa de conta autenticada de outro e-mail e aceitação válida de usuário preexistente logado. Este é um **teste focal novo**, não uma nova execução integral da suíte.
3. A HEAD da branch após esses commits ainda precisa de CI remoto e QA global atualizado. **Nunca marcar o CircleCI final como verde com base no run antigo `9a49d701cd`.**

## G0 | CI e integração controlada (bloqueia release)

- [ ] Abrir a execução de GitHub Actions do commit funcional `6a0de7cd` / run `44139466457`; conferir mensagem de falha de inicialização dos DOIS jobs com **zero steps**. Verificar em *Settings → Actions* habilitação/runner, e em *Settings → Billing* uso, cotas e spending limits da conta proprietária. O diagnóstico exato depende do painel GitHub.
- [ ] Abrir o projeto no CircleCI, selecionar a branch da PR #127, executar/verificar pipeline para o **último SHA**, contendo `npm test`, `test:production`, `test:stress`, `test:recovery`, `build`, `npm audit`, `test:e2e` e `test:compat`. Registrar URL, commit, jobs reais e contadores.
- [ ] Validar proteção de `main` e nomes reais dos checks obrigatórios; só trocar exigências após confirmação do novo provedor, **sem bypass**.
- [ ] Revisar diffs, CI e `main` atualizado; integrar PR #127 de forma controlada **somente quando verde**. Testes do sandbox não autorizam merge com required checks pendentes.
- [ ] Repetir teste de pipeline na `main` depois do merge.

## G1 | Infraestrutura real (depende de domínio/host/segredos)

- [ ] Definir domínio próprio, DNS, responsável operacional e host persistente Linux/Node 24.
- [ ] Instalar Caddy TLS HTTPS com API só em loopback, headers HSTS/CSP, firewall, conta systemd restrita e segredo MFA/backup fora do Git; ver `DEPLOYMENT.md` e `PRODUCTION_READINESS_2026-11-17.md`.
- [ ] Rodar `npm run smoke:production -- https://DOMINIO_REAL`, verificar cookies seguros no navegador com TLS real, alertas e rollback.
- [ ] Programar backup cifrado + envio **offsite**, testar restauração em ambiente separado com dados representativos, integridade/FK, retenção, rotação de chaves e incidente de disco cheio.
- [ ] Teste de carga concorrente com rede/host reais e métricas de latência. Verificar rate limits também na borda.

## G2 | Segurança, identidade e operação (bloqueia onboarding público)

- [x] Bloqueio defensivo de auto-cadastro por mero link de convite em modo produção já implementado e agora coberto pelo teste focal.
- [ ] Decidir e implantar fluxo robusto de comprovação de identidade antes de habilitar autoinscrição pública. Até lá, criar conta por procedimento administrativo seguro e deixar o usuário entrar na conta existente para aceitar o convite. Sem alegar verificação de e-mail inexistente.
- [ ] Auditoria WCAG/tecnologia assistiva + pentest externo independente, gestão de segredos, auditoria de privacidade/LGPD, termos, retenção e resposta a incidente.
- [ ] Monitoramento de serviço/erros/backup/WAL/TLS e proprietário de suporte operacional.

## G3 | Funcionalidades futuras, NÃO são bugfixes

- [ ] Definir produto de planos/assinaturas/faturamento. Não implementar gateway sem escopo nem inventar receita.
- [ ] Escolher canal e provedor de identidade para login WhatsApp se for requisito comercial, com custo/compliance e resistência a abuso.
- [ ] Agente IA Gemini com credenciais protegidas, isolamento por empresa, custos e confirmações explícitas.
- [ ] Planora Food somente após autorização em etapa própria.

**Release decision:** manter `NO-GO` enquanto G0/G1/G2 estiverem abertos. Não alterar `main` por conveniência e não guardar segredos em documentação.
