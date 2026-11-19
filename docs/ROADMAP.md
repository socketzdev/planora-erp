# Roadmap realista e backlog técnico

> Documento de **planejamento**, não catálogo de recursos existentes. Atualizado a partir do código e prioridades em 2026-11-16. Nenhuma data de entrega é compromisso sem planejamento operacional.

## Release-gates atualizados (17/11/2026)

- [x] CircleCI conectado pelo proprietário e primeira execução remota **Success** no commit `9a49d701cd` da branch; configuração atual inclui 60 testes Node (snapshot anterior), 39 Playwright, 4 smoke cross-browser, 4 recovery, 1,3 milhão de verificações e **8 testes adicionais de configuração de produção**.
- [x] Novas verificações de produção (modo HTTPS, cookies `Secure`, CSP, HSTS, proxy confiável, backend só loopback, modelos systemd/Caddy) **8/8 PASS**; regressão backend relacionada **18/18 PASS** em sandbox Node 24.
- [x] Serviço `deploy/planora-api.service` e verificador `npm run smoke:production` criados, sem segredos, DNS, operações de escrita ou deploy automático.
- [ ] **Confirmar CircleCI verde no HEAD final** da PR #127. A conexão GitHub não autoriza ler status privados dos commits (HTTP 403); GitHub Actions continua falhando antes dos steps.
- [ ] **Revisar e integrar PR #127 na main somente após CI de HEAD aprovado**; não forçar proteção da branch. Não confundir `mergeable=true` com CI aprovado.
- [ ] **Homologação real de produção:** domínio HTTPS, backend Node24 supervisionado, volume persistente, backups offsite comprovados, restore drill representativo, alerta/monitoramento, teste de carga, auditoria WCAG/pentest, LGPD e verificação de identidade para convites. Status **NO-GO** até esses gates.
- Documento canônico: [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md), com comandos, responsáveis e evidência exata. Os itens antigos abaixo preservam histórico e não substituem este gate.

## Estado de referência

**Implementado na branch da PR #127:** login e sessão real, MFA opcional, Superadmin com indicadores reais, cadastro/edição/ativação de empresas, histórico administrativo paginado, provisionamento v6, equipe por tenant v5, idempotência, backups criptografados por CLI e UI shadcn. **Validação local intensiva** (58 testes Node, 1.300.000 verificações de estresse, 30 Playwright Chromium, build e auditoria PASS; CI remoto e produção ainda pendentes). Não representa produção nem ERP Food.

## Alternativa de CI sem pagamento

- [x] Criar configuração `.circleci/config.yml` do **CircleCI Free**, com Node/build/audit/Chromium em um só job e documentação [CIRCLECI.md](CIRCLECI.md).
- [ ] Proprietário conectar Github → CircleCI Free e selecionar o repositório privado; **não criar plano pago nem informar cartão**.
- [ ] Obter execução realmente verde na branch `main` e registrar URL/SHA/testes.
- [ ] Revisar checks obrigatórios e apenas então considerar desativar os workflows antigos que continuam falhando por falta de runner.

## P0: estabilizar a base antes de operar clientes

- [x] Integrar PR #122 com correções de idempotência, auditoria, UI MFA e navegação.
- [x] Executar testes em ambiente isolado Node 24: 33 unit/HTTP, build, auditoria deps produção e 4 E2E.
- [ ] **Consertar GitHub Actions:** jobs executam `failure` sem alocar runner (runner id 0, zero steps); inspecionar permissões, runners, plano/cotas/billing, depois obter testes verdes na `main`.
- [ ] Testar migração v2→v3 em **cópia real** de SQLite persistente, com backup verificado e rollback.
- [ ] Completar Playwright para ativação TOTP, uso de código de recuperação e desativação; testar perda de sessão no processo.
- [ ] Auditoria de acessibilidade e responsividade em 390, 768, 1440 px e navegação por teclado.
- [ ] Testar falhas de rede, retries, timeout, carga e concorrência, inclusive CRUD idempotente.
- [ ] Reavaliar dependências e corrigir alertas de produção caso surjam.

## P1: operação e segurança de infraestrutura

- [ ] Definir ambiente/servidor, HTTPS/TLS, CSP, cookies Secure/__Host, reverse proxy e `AUTH_TRUSTED_PROXY_IP`; homologar no domínio real.
- [ ] Configurar serviço Node como usuário restrito, diretórios seguros, backups agendados, offsite, retenção, verificação periódica e restore drill completo.
- [ ] Observabilidade: latência API/DB, erros 4xx/5xx, autenticação/bloqueios, espaço em disco/WAL e alertas.
- [ ] Política de logs sem segredos, retenção e exclusão conforme legislação aplicável.
- [ ] Revisão de segurança independente, proteção edge, teste adversarial, plano de incidentes e verificação de dependências.
- [ ] Estabelecer regras de liberação/rollback e health/readiness mais amplo.

## Fechamento do Superadmin: gestão administrativa e evidências (17/11/2026)

- [x] Edição de nome/telefone com validação estrita e auditoria transacional, sem liberar campos de provisionamento/tenant.
- [x] Histórico real de alterações por empresa, com paginação, identificação do responsável e acesso somente Superadmin.
- [x] Edição e histórico visíveis em componentes shadcn da página Empresas e do modal Estrutura.
- [x] Em sandbox Node 24.22.1, **58/58 testes Node passaram**, build passou e auditoria das dependências de produção reportou 0 vulnerabilidades.
- [x] **E2E Chromium verde:** suíte completa reexecutada no Ubuntu 26.04.1, **30/30 testes passaram**, incluindo 16 cenários novos HTTP de segurança e 6 de responsividade/resiliência. Ambiente anterior Amazon Linux foi substituído, não há mais bloqueio de navegador no ambiente atual.
- [ ] **CI remoto verde e merge revisado na main:** run GitHub Actions `44074149155` falhou com jobs sem executar etapas (`steps=[]`); requer liberar runners ou conectar CircleCI Free.
- [x] QA de overflow em 320/390/768/1440px, comportamento Escape/foco, limpeza de dados antigos após erro de rede, autorizações adversariais e idempotência HTTP com 20 requisições simultâneas, em Playwright no Ubuntu.
- [ ] Auditoria WCAG abrangente, teste persistente de backup/restore com migração representativa e concorrência real **entre processos**, além de validação de acessibilidade com tecnologia assistiva.
- [ ] Homologação de produção apenas com servidor HTTPS/proxy, monitoramento, restore drill e revisão independente.

Evidência e bloqueios completos em [SUPERADMIN_COMPLETION.md](SUPERADMIN_COMPLETION.md) e [HOMOLOGATION_SUPERADMIN_2026-11-17.md](HOMOLOGATION_SUPERADMIN_2026-11-17.md).

## Integrações gratuitas do Superadmin

- [x] Implementar WhatsApp click-to-chat **manual**, com telefone completo e links oficiais (sem API/login).
- [x] Implementar exportação CSV protegida para Excel/Google Sheets, filtros, escape seguro e auditoria.
- [x] Adicionar `/superadmin/integrations` e estados honestos Disponível/Planejado.
- [ ] Integrações de API oficiais, webhooks e sincronização automatizada exigem fundação multitenant, credenciais externas, política de custos e aprovação específica. Veja [INTEGRATIONS.md](INTEGRATIONS.md).

## P2: fundação multitenant antes do Food

- [x] **Etapa 1:** criar a fundação de isolamento lógico de dados: migration v4, vínculos explícitos, checagem servidor sem bypass Superadmin, settings por empresa, audit e testes de acesso cross-tenant. Consulte [TENANCY.md](TENANCY.md).
- [x] Modal shadcn **Estrutura** com contagens reais por empresa, sem provisionar nem habilitar Food.
- [x] **Etapa 2:** gestão real de usuários e cargos por tenant (v5), convites manuais de uso único, criação de conta, owner/manager/waiter/cashier, UI shadcn, revogação e testes de segurança. Veja [TEAM.md](TEAM.md).
- [x] **Etapa 3 (fundação técnica):** provisionamento transacional/idempotente do workspace vazio e esquema básico de categorias/mesas, sem operações, UI de retry e testes Node. Veja [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).


- [x] Definir tenant/empresa, associação de usuários, cargos e matriz básica por empresa (v4/v5). Os privilégios de pedidos/mesas serão criados com as APIs Food.
- [x] Ciclo de vida técnico `pending/provisioning/ready/failed` com criação atômica e retry idempotente; `ready` NÃO significa PDV ou mesas operacionais.
- [x] Isolamento lógico e FK/escopo para configurações existentes com `company_id`, vínculo e testes na v4. **Ainda faltam** isolamento e FKs compostas para os futuros pedidos, mesas, comandas e recursos operacionais Food.
- [ ] Testes contra acesso cross-tenant e autorização horizontal, concorrência, desativação, exclusão e retenção.
- [x] Convite manual de 48h, onboarding com senha, recuperação administrativa via CLI, revogação de vínculo e auditoria por empresa. **Pendente para produção:** verificação independente de identidade/e-mail, reset self-service, retenção e antiautomação.
- [ ] Decidir se SQLite único segue adequado ou se migração para outro DB é necessária, com ADR documentada.

## P3: operação Planora Food (módulo futuro, explicitamente aprovado caso a caso)

- [ ] Catálogo de produtos/categorias/variações, preços, disponibilidade e configurações por empresa.
- [ ] Mesas, abertura por toque, estados, comandas, adicionar itens, transferir, dividir conta e concluir.
- [ ] PDV balcão e fluxo de caixa com modelo de cobrança/pagamento definido, sem gateway obrigatório não solicitado.
- [ ] Pedidos/cozinha e impressão térmica de comandas, protocolos/printers suportados e testes reais. Evitar assumir KDS obrigatório.
- [x] Cargos por empresa garçom/caixa/gerente criados na v5 e auditados em administração de equipe. **Pendente:** permissões e auditoria de ações Food reais, que ainda não existem.
- [ ] Cliente/CRM, estoque (se aprovado), relatórios reais e sincronização confiável.
- [ ] Web mobile-first; avaliar app Expo/RN após estabilizar APIs e perfis; não criar duas implementações divergentes.

## P4: outras plataformas e automação

- [ ] Barbearia, roupas e imobiliárias, somente com especificação e isolamento.
- [ ] Autenticação por telefone/WhatsApp, **se validada** técnica, legal e financeiramente.
- [ ] Agent Gemini tipo painel lateral ClickUp, com autorização por empresa, ferramentas limitadas, confirmação para mutações, custos, logging seguro e testes contra prompt injection.
- [ ] Planos/assinaturas/billing e financeiro real após definir escopo, impostos e integração adequada.
- [ ] Documentação de API por versão, métricas/SLOs e escala após validar usuários reais.

## Critérios para marcar um item como concluído

1. Código executável integrado no HEAD, não só arquivo de design.
2. API/DB/frontend e regras de permissão funcionando em happy path e falhas.
3. Testes automatizados rodados e/ou QA manual documentado com SHA/ambiente.
4. Documentação, contrato, changelog e handoff atualizados.
5. Para produção, evidência de infra real, backup/restore, segurança e CI **executado**.
