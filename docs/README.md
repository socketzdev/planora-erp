## Planora Food, fase 3

- [Estoque integrado às comandas, fichas técnicas, alertas e relatórios operacionais](FOOD_PHASE3_2026-11-21.md). PR #176 em rascunho, ainda não homologada nem mesclada.

## Nova etapa do Food

- [Caixa, turnos, pagamentos parciais, conferência e impressão incerta, fase 2](FOOD_PHASE2_2026-11-21.md). Em revisão na PR #176; não homologado nem mesclado.

## Planora Food · fundação em PR (21/11/2026)

- [Arquitetura operacional Food, papéis, offline, impressão e limites fiscais](FOOD_ARCHITECTURE_2026-11-21.md)
- Rotas e payloads: [API](API.md). Equipes e cargo entregador: [TEAM](TEAM.md).
- Primeiro release **não é homologado**: sem CI, sem validação em dispositivo real, sem autorização de NFC-e e sem garantia de impressora conectada.

## Notificações reais do Superadmin v16 (20/11/2026, PR em revisão)

A antiga campainha desativada do cabeçalho foi substituída por uma caixa de entrada **persistida no SQLite por Superadmin**, com alertas de auditoria de empresas, equipe, segurança e licenças, contador, leitura/arquivo, preferências e painel shadcn responsivo. Consulte [NOTIFICATIONS.md](NOTIFICATIONS.md) para limites, API, segurança e testes. A branch ainda não foi homologada em CircleCI e não utiliza serviço externo de push.

---

## Convites administrativos da plataforma v12 (branch de desenvolvimento)

Agora a equipe administrativa global possui convites de 48 horas, uso único, OTP WhatsApp para cadastro de novos administradores, aceite por conta existente e UI shadcn com status e revogação. Integração empilhada sobre a PR #130, ainda sem merge e sem validação CircleCI oficial. Guia de segurança e limites: [PLATFORM_ADMIN_INVITATIONS.md](PLATFORM_ADMIN_INVITATIONS.md), [QA](QA_PLATFORM_ADMIN_INVITATIONS_2026-11-19.md). **Não é um mecanismo de verificação de e-mail nem fluxo automático de envio do convite**.

---

## Equipe administrativa shadcn da plataforma (branch de desenvolvimento, 19/11/2026)

A página `/superadmin/team` e a migração SQLite v11 adicionam gestão de administradores globais com cargos `owner|admin|viewer`. É **diferente** da gestão de funcionários em uma empresa. API, segurança, migração, QA e limitações em [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md). A implementação está empilhada sobre a PR #129, ainda sem integração na `main`; CI oficial não confirmado, sem criar Food operacional.

## Nova autenticação WhatsApp OTP, PR #127 (19/11/2026)

Veja [WHATSAPP_AUTH.md](WHATSAPP_AUTH.md) para vínculo verificado, login por número, MFA, schema v7 e configuração oficial Meta. A entrega real não foi testada e a função fica desabilitada sem credenciais. Testes isolados mais recentes: 81 Node, 44 E2E Chromium, 4 browsers, 9 produção simulada, 4 recovery e 7 stress aprovados; CircleCI remoto ainda pendente.

## QA corretiva mais recente (19/11/2026)

[QA_RELEASE_2026-11-19.md](QA_RELEASE_2026-11-19.md) registra correções transacionais em login/MFA e a bateria isolada de 73 testes Node, 42 E2E, build e verificações de segurança. **A PR #127 continua separada da main e não é uma homologação em produção.**

## Retenção de convites e QA adicional (17/11/2026)

Os convites expirados há pelo menos 30 dias agora são removidos automaticamente na manutenção e nas novas criações autorizadas, mantendo auditoria separada. Foram criadas regressões de limpeza e da barreira de identidade em produção: **21/21 testes selecionados PASS** em Node 24.22.3. **Não equivale** à execução completa de testes/E2E da nova HEAD ou CI remoto verde. Leia [SUPERADMIN_RELEASE_GATE_2026-11-17.md](SUPERADMIN_RELEASE_GATE_2026-11-17.md).

## Situação atual do Superadmin e release gate (17/11/2026)

A fundação administrativa está implementada e testada em sandbox, mas a PR #127 **não está integrada à main** e **não está liberada para produção**. O novo teste de identidade de convite em produção (`tests/production/invite-identity.test.mjs`) passou **1/1** em Node 24.22.3, separado da bateria anterior. Para lista centralizada de funções reais, pendências de CI, infraestrutura, identidade, privacidade e limites do escopo, leia [SUPERADMIN_RELEASE_GATE_2026-11-17.md](SUPERADMIN_RELEASE_GATE_2026-11-17.md). Não inferir que planos, billing, login WhatsApp, agente IA ou Food foram implementados.

# Base de conhecimento do Planora

> **Índice canônico para humanos e agentes de IA.** Atualização de desenvolvimento em 2026-11-17 na branch `feat/team-and-workspace-foundation-v6-20261117`. A `main` ainda não inclui necessariamente v5/v6. Antes de trabalhar, confirme o HEAD atual: o código é a fonte da verdade quando este índice ficar desatualizado.

## Ordem obrigatória de leitura

1. [AGENTS.md](../AGENTS.md): instruções para qualquer IA ou colaborador.
2. [AI_HANDOFF.md](AI_HANDOFF.md): estado atual, o que foi decidido, próximo trabalho e riscos conhecidos.
3. [PRODUCT.md](PRODUCT.md): o que o Planora é, o que existe e o que ainda é visão de produto.
4. [ARCHITECTURE.md](ARCHITECTURE.md) e [FILE_MAP.md](FILE_MAP.md): componentes, fronteiras e localização exata do código.
5. [DATABASE.md](DATABASE.md) e [API.md](API.md): modelo persistido e contratos HTTP.
6. [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md) e [SECURITY.md](SECURITY.md): autenticação, proteção e modelos de risco.
7. [FRONTEND.md](FRONTEND.md) e [DESIGN_SYSTEM_SUPERADMIN.md](DESIGN_SYSTEM_SUPERADMIN.md): navegação, componentes e identidade visual.
8. [DEVELOPMENT.md](DEVELOPMENT.md) e [TESTING.md](TESTING.md): setup, comandos, testes e critérios de aceitação.
9. [DEPLOYMENT.md](DEPLOYMENT.md), [RUNBOOK.md](RUNBOOK.md) e [TROUBLESHOOTING.md](TROUBLESHOOTING.md): operação, backup e incidentes.
10. [DECISIONS.md](DECISIONS.md), [ROADMAP.md](ROADMAP.md) e [CHANGELOG.md](CHANGELOG.md): escolhas, tarefas não realizadas e marcos.

## Equipes e permissões por empresa (v5)

- [TEAM.md](TEAM.md): cargos owner/manager/waiter/cashier, convites por link manual de 48h e uso único, cadastro de conta, gestão por empresa, limites de segurança, APIs, testes e próximos passos.

## Arquitetura multiempresa v4

- [TENANCY.md](TENANCY.md): auditoria antes da implementação, vínculos explícitos, autorização servidor, migração SQLite v4, APIs isoladas, testes de acesso horizontal e padrões obrigatórios para futuros módulos Food. **O gerenciamento de equipes está implementado na v5 e o bootstrap técnico vazio na v6; pedidos e caixa manual existem desde a v18–v23 na `main`; PDV de balcão, KDS e SSE existem na integração da homologação (v26, sem merge na `main`)**. Consulte [TEAM.md](TEAM.md).

## LGPD, fiscal e pagamento

- [LGPD.md](LGPD.md): inventário de dados, bases legais, minimização de PII, retenção/exclusão, exportação e exclusão por anonimização, consentimento, DPO (ainda não nomeado) e plano de resposta a incidentes.
- [DECISOES_FISCAL_PAGAMENTO.md](DECISOES_FISCAL_PAGAMENTO.md): decisões pendentes de NFC-e (F1/F2), gateway (P1/P2) e PDV de balcão (D3); o que o Jonas precisa decidir e fornecer (certificado A1, CSC, IE, conta de gateway, quem recebe o dinheiro). Nenhum provedor escolhido, nenhuma conta criada.

## Fluxo de empresa, branding e onboarding

- [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md): criação idempotente de empresa, plano/trial e estados de setup.
- [COMPANY_PROFILE_BRANDING.md](COMPANY_PROFILE_BRANDING.md): logo, banner, descrição e site da empresa.
- [OWNER_ONBOARDING.md](OWNER_ONBOARDING.md): cadastro e verificação do primeiro proprietário da empresa.

## Integrações disponíveis no Superadmin

- [INTEGRATIONS.md](INTEGRATIONS.md): WhatsApp click-to-chat, exportação CSV para planilhas, segurança, privacidade, limites e próximos conectores. Não confundir com WhatsApp Business API, OTP ou sincronização externa.

## Skills de engenharia recomendadas

- [ENGINEERING_SKILLS.md](ENGINEERING_SKILLS.md): pesquisa de skills Apple/design, React/Vite, acessibilidade, Playwright e OWASP; uso seguro, limites e comandos opcionais. Nenhuma instalação automática é necessária.

## Entrada automática por ferramenta de IA

Todas apontam para o **mesmo contrato central** `AGENTS.md`. Não criar regras paralelas que divergem.

| Ferramenta | Arquivo no repositório |
|---|---|
| Codex, OpenCode e agentes compatíveis | [`AGENTS.md`](../AGENTS.md) |
| Claude Code | [`CLAUDE.md`](../CLAUDE.md) |
| Gemini CLI | [`GEMINI.md`](../GEMINI.md) |
| GitHub Copilot | [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) |
| Cursor | [`.cursor/rules/planora.mdc`](../.cursor/rules/planora.mdc) |
| Cline | [`.clinerules/01-planora.md`](../.clinerules/01-planora.md) |

Se uma ferramenta não lê automaticamente o adaptador, abra manualmente `AGENTS.md` e `docs/AI_HANDOFF.md` no contexto antes de pedir alterações.

## Integração contínua oficial: GitHub Actions

- Workflow `.github/workflows/ci.yml`, job `planora-quality`; substituto local `npm run ci:local`. **CircleCI foi descontinuado pelo proprietário em 05/12/2026 — não usar**; [CIRCLECI.md](CIRCLECI.md) permanece só como histórico (execução verde apenas no commit histórico `9a49d701cd`, que **não confirma a HEAD atual**).

## Homologação estendida e preparação de produção (17/11/2026)

- **[HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md](HOMOLOGATION_AUTH_BACKUP_FINAL_2026-11-17.md)**: **homologação mais recente** da PR #127, com correção de races de scrypt/sessões, proteção de backup por descritor exclusivo, 149 hashes e validação integral 67 Node + 43 Chromium + 4 browsers + produção/stress/recovery. **Substitui números de snapshots anteriores.**

- **[HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md): evidência mais recente da PR #127 (SHA de código, 134 hashes, 63 Node + 43 Chromium + 4 compat + production/recovery/stress, build e audit); escopo sem Food, correções e gates restantes. Sobrepõe contagens de snapshots antigos abaixo.**

- [HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md](HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md): bateria ampliada de 60 testes Node, 43 Playwright, 1,3 milhão de verificações e 4 testes de recovery, aprovados em ambiente isolado. **Não equivale a deploy real.**
- [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md): controles reais implementados no código, unit systemd, verificador HTTPS somente leitura, **8/8 testes novos PASS**, preparação de infraestrutura, gates de liberação e riscos ainda abertos.
- [DEPLOYMENT.md](DEPLOYMENT.md): instalação HTTPS/Caddy e backend em loopback; exemplos não instalados.
- O CircleCI ficou verde em commit anterior **`9a49d701cd`**, confirmado por captura do proprietário; **novo head ainda sem status remoto observável**. A PR #127 segue sem merge na main. Nenhuma plataforma conectada revelou deploy da versão atual em ambiente de produção.

## Regras de confiabilidade

- **Implementado** = existe código executável nessa base, não apenas um botão, design, teste textual ou documento.
- **Testado** = há resultado observável dos testes na versão especificada; não extrapole para produção.
- **Planejado** = ainda não deve ser tratado como função existente.
- **Histórico** = captura de um estágio anterior; leia para contexto, mas NÃO use como contrato atual.
- Em conflito: implementação do HEAD > testes que exercitam a implementação > documentação canônica recente > notas históricas > suposições da IA.
- Não altere `main` com mudanças incertas de autenticação, banco ou segurança; crie branch/PR, valide e só então integre.

## Documentos existentes de contexto histórico

- [AUDIT_REMEDIATIONS.md](AUDIT_REMEDIATIONS.md): primeira auditoria de 2026-11-16, por identificadores.
- [AUDIT_SECOND_PASS_2026-11-16.md](AUDIT_SECOND_PASS_2026-11-16.md): segunda auditoria, validação de 33 testes Node, build e 4 Playwright no commit anterior.
- [DASHBOARD_DESIGN.md](DASHBOARD_DESIGN.md), [EFFERD_DASHBOARD_3.md](EFFERD_DASHBOARD_3.md) e [SUPERADMIN_SIDEBAR.md](SUPERADMIN_SIDEBAR.md): decisões e iterações de interface; algumas referências a componentes ficaram obsoletas.
- [FIRST_RUN_OVERVIEW.md](FIRST_RUN_OVERVIEW.md) e [ILLUSTRATIONS.md](ILLUSTRATIONS.md): uso inicial e origem das ilustrações.

## Como manter a documentação viva

Toda PR que alterar API, fluxo, schema, componentes públicos ou escopo deve atualizar o documento correspondente **na mesma PR**, mais [CHANGELOG.md](CHANGELOG.md) se representar um marco. Informe SHA, comandos realmente executados e pendências sem inventar resultados. Antes de encerrar uma tarefa, atualize [AI_HANDOFF.md](AI_HANDOFF.md) com o estado verificável para o próximo agente.

## Fundação de workspace técnico v6

- [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md): schema, criação transacional, retries, autorização tenant, semântica de `ready`, endpoints, testes e limites do trabalho. Nenhum menu/mesa/pedido é inventado e o Food operacional permanece em desenvolvimento.
