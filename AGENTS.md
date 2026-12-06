## Escopo autorizado: Food etapa 3 (21/11/2026)

Implementar estoque de ingredientes, fichas técnicas, consumo/estorno no pedido e relatórios operacionais 7/30 dias foi autorizado nesta conversa, sempre na **mesma PR #176**, sem merge. Schema v20, alertas do garçom, telas de proprietário em componentes separados; manter shadcn limpo e mobile iOS. Sem KDS, nota fiscal, confirmação bancária ou estimativa inventada de receita. Leia docs/FOOD_PHASE3_2026-11-21.md. Exigir CI, testes de concorrência e staging antes de alegar produção.

## Continuação autorizada: Food etapa 2 (21/11/2026)

A segunda implementação do Planora Food continua na **mesma PR #176**, sem merge. A v19 adiciona caixa manual, conferência de turnos e pagamento parcial; a impressão incerta exige revisão/ACK humano; NFC-e e gateway **não** estão implementados. Documentação técnica: docs/FOOD_PHASE2_2026-11-21.md. Manter Superadmin e primeira etapa sem alterações visuais desnecessárias. Exigir testes e staging antes de alegar produção.

## Novo escopo autorizado: fundação do Planora Food (21/11/2026)

O proprietário autorizou expressamente iniciar o Food neste chat, incluindo mesas, pedidos, garçom mobile offline, entregador mobile e impressoras de comandas, sem KDS. Isso **substitui o congelamento datado de 17/11/2026 apenas para esta entrega**. Branch de revisão: `feat/food-operations-foundation-20261121`, nunca merge automático. A documentação atualizada é `docs/FOOD_ARCHITECTURE_2026-11-21.md`. Não declarar Food completo, fiscal configurado, impressão física homologada, testes verdes ou liberação comercial antes de verificar.

## Novo login WhatsApp na branch da PR #127 (v7)

Login pelo número somente após vínculo verificado por OTP oficial Meta, senha e MFA exigidos ao vincular, OTP de cinco minutos e limites de solicitação/tentativas. MFA continua ativo após entrada por WhatsApp; e-mail/senha permanece como recuperação. Sem credenciais Meta, feature desabilitada. Nunca usar wa.me como autenticação nem alegar gratuidade infinita. Leia [docs/WHATSAPP_AUTH.md](docs/WHATSAPP_AUTH.md). CI oficial GitHub Actions (CircleCI descontinuado pelo proprietário em 05/12/2026), exigir HEAD verde antes de merge.

# AGENTS.md | Contrato obrigatório para IAs que trabalham no Planora

> LEIA ANTES DE MODIFICAR QUALQUER ARQUIVO. Este é o ponto de entrada para assistentes de código, humanos, agentes de PR e automações. Documentação central: [docs/README.md](docs/README.md). Contexto de retomada: [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md).

## Identidade e hierarquia de verdade

- **Nome comercial e repo:** Planora. Nunca renomear para "Planora 2.0".
- **Repositório:** `socketzdev/planora-erp`; branch estável de trabalho: `main`. Não presumir que PR, commit ou publicação foram concluídos: conferir.
- **Produto desejado:** SaaS ERP multiempresa, mas a **implementação atual é apenas login + Superadmin com gestão administrativa de empresas**. Consulte [docs/PRODUCT.md](docs/PRODUCT.md) antes de ampliar o escopo.
- Fonte de verdade: **código no HEAD** > testes atuais > [docs/README.md](docs/README.md), documentação canônica > notas históricas > memória ou suposições.
- Ao encontrar divergência entre código e documento, verifique no código, corrija o documento na mesma PR e registre a decisão.

## Congelamento de escopo nesta fase (decisão do proprietário, 17/11/2026)

**Não desenvolver Planora Food operacional até pedido explícito.** Permitido nesta etapa: autenticação, Superadmin, gestão de empresas/equipes, isolamento e bootstrap técnico de workspace vazio, testes, segurança, documentação, CI e preparação de produção. **Proibido sem nova autorização:** telas/APIs de mesas, pedidos, comandas, catálogo de itens, PDV, cozinha, estoque, impressão e qualquer mock que os apresente como funcionais. Resultados da auditoria final estão em [docs/HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md](docs/HOMOLOGATION_NOFOOD_FINAL_2026-11-17.md). Um pedido posterior expresso pode alterar este escopo.

## Estado atual e proibições de marketing técnico

**Existe:** Node.js/SQLite, login por e-mail/senha, sessão cookie, MFA TOTP opcional, Superadmin, dashboard real, CRUD administrativo parcial de empresas, migração SQLite v6, backup criptografado, navegação shadcn e testes. Inclui integrações **sem OAuth** no Superadmin: WhatsApp click-to-chat por link e exportação CSV de cadastros para planilhas. Veja [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

**A fundação v4 de isolamento lógico e a gestão de equipes v5 existem:** contexto de tenant no servidor, vínculos e cargos por empresa, convites de uso único, onboarding com senha, área de funcionários e controles de proprietário/gerente. Consulte [docs/TENANCY.md](docs/TENANCY.md) e [docs/TEAM.md](docs/TEAM.md). **A v6 prepara automaticamente o workspace técnico isolado e vazio**, mas **não existe ainda:** operação Food de mesas/comandas/PDV, impressão, estoque, financeiro real/billing, gateway, WhatsApp OTP/login, agente IA funcional, app mobile. Não confundir controle de acesso com módulo Food pronto. NÃO apresentar recursos futuros como prontos nem mostrar telas clicáveis falsas.

**Sentidos exatos:** `company.status=active` é cadastro ativo, não "empresa operando"; `setupStatus=ready` significa apenas workspace técnico preparado, **não** restaurante funcionando. `not_configured` indica cadastro legado pendente de bootstrap. `platform=food` é compatibilidade técnica, ocultar branding Food no Superadmin.

## Stack que deve ser preservada

- Vite 8, React 19, TypeScript, Tailwind 4, shadcn/ui `radix-nova`, Radix, Lucide, Recharts; preset visual `b2pjIZwOW`, referência Efferd Dashboard 3 adaptada.
- Node.js ESM (suporte do `package.json`: >=22.16 e <25, recomendado 24), `node:http` + `node:sqlite` DatabaseSync + SQLite WAL, sem ORM.
- Componentes da registry em `src/components/ui`; app em `src/components`, APIs em `server`, testes em `tests`, notas em `docs`.
- Nunca importar bibliotecas novas sem justificativa, avaliação de segurança, licença e teste.

## Design: o que o usuário aprovou

- Estética Apple-inspired **minimalista, muito moderna, detalhada e organizada**, com **fundo branco puro**. O verde é **acento** ou gradiente suave dentro de cards, não plano de fundo da página.
- UI shadcn bem alinhada, tipografia limpa, glass **sutil**, bordas finas, espaçamento consistente, componentes com estado vazio e responsividade real.
- **Exceção posterior de 21/11/2026:** em telas **até 767px apenas**, visual inspirado no iPhone/iOS (fundo grouped cinza-claro, tabbar, safe areas e superfícies Apple-like) é autorizado. **No PC (>=768px), não alterar nada**: permanece fundo branco puro, sidebar Efferd, densidade e zoom 105%. Documento: [docs/IOS_MOBILE_VISUAL_2026-11-21.md](docs/IOS_MOBILE_VISUAL_2026-11-21.md).
- Sidebar Efferd 3/shadcn, colapsável, layout próprio; não aumentar a sidebar quando ajustar escala do conteúdo (~105% solicitado historicamente).
- Dashboard do **Superadmin** com saudação, ação "Criar empresa", KPIs de cadastros reais, tendências e lista; não inventar receitas, pagamentos, clientes ou transações.
- **Exceção autorizada pelo proprietário em 20/11/2026:** "Planora Food" e os produtos futuros podem aparecer somente no **seletor de tipo do modal Criar empresa**; módulos futuros ficam desabilitados. Não usar branding Food no dashboard, sidebar ou outras páginas enquanto não houver produto implementado. A ilustração da sidebar tem X para dispensa e é persistida por ID de usuário.
- Priorizar design acessível e interface funcional a mosaicos genéricos. Referência concreta: [docs/FRONTEND.md](docs/FRONTEND.md) e [docs/DESIGN_SYSTEM_SUPERADMIN.md](docs/DESIGN_SYSTEM_SUPERADMIN.md).

## Regras de segurança, sem exceção

1. Autenticação e autorização **no servidor**, nunca só em estado React. Superadmin somente após papel consultado no SQLite.
2. Cookies de sessão HttpOnly, escopo mesma origem. Não guardar token, senha, MFA, recovery code, chave ou dado secreto em localStorage, logs, arquivos públicos ou Git.
3. Exigir Origin exata em mutações, validar entrada, parametrizar SQL, aplicar rate limit a ações sensíveis, auditar mutações, não expor erros internos.
4. `MFA_ENCRYPTION_KEY` e `BACKUP_ENCRYPTION_KEY` independentes e privadas. Nunca adicionar valores reais a documentação.
5. Criar empresa de forma transacional/idempotente, preservar `request_key` em retries e schema compatível com dados preexistentes.
6. Para qualquer módulo multiempresa futuro, exigir isolamento de tenant **em toda query e autorização**, com testes positivos e negativos. Não inferir tenant só do frontend.
7. Não declarar "seguro", "homologado" ou "em produção" sem verificações efetivas descritas em [docs/SECURITY.md](docs/SECURITY.md) e [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Processo obrigatório para cada tarefa

1. Ler este arquivo, [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) e documento da área. Confirmar branch, HEAD e estado da PR.
2. Entender pedido, mapear arquivos/testes afetados e distinguir **conhecido, hipótese e não implementado**.
3. Trabalhar numa **branch**; evitar sobrescrever trabalho existente; salvar commits pequenos e descritivos.
4. Alterações de banco: migração aditiva testada em DB novo + legado, backup/restauração antes de implantação. Nunca perder dados nem sobrescrever base viva.
5. Alterações de API: ajustar `src/lib/auth-client.ts`, `docs/API.md`, testes HTTP e interface.
6. Alterações de UI: usar `@/components/ui`, respeitar padrões visuais, testar mobile e estado vazio/carregado/erro.
7. Verificações exigidas quando o ambiente permitir: `npm ci`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high`, `npm run test:e2e`. Registrar exatamente o que rodou e o que falhou. Não maquiar CI.
8. Atualizar documentação canônica, [docs/CHANGELOG.md](docs/CHANGELOG.md) e o handoff de forma coerente com o trabalho.
9. Abrir PR, fazer review e **não fazer merge de mudança funcional não validada**. Relatar SHA, branch, PR, evidências e limitações ao final.

## CI oficial: GitHub Actions (decisão do proprietário, 05/12/2026)

**Único provedor de CI automatizado:** GitHub Actions, workflow `.github/workflows/ci.yml`, job `planora-quality`. **CircleCI foi descontinuado pelo proprietário em 05/12/2026 — não usar, não reintroduzir** (config e gate removidos na integração da homologação; [docs/CIRCLECI.md](docs/CIRCLECI.md) é histórico). Substituto local: `npm run ci:local` (`scripts/ci-local.sh`), que registra o SHA exato testado. **Gate = CI verde no SHA exato** (GitHub Actions ou `ci:local` documentado). Se o status não estiver acessível, registrar como não confirmado, nunca declarar verde.

## Convenções para próximos agentes

- PT-BR claro em textos de produto/docs; identificadores de código em inglês quando já adotados. Não reformate arquivos sem necessidade.
- Não manter comentário ou documentação que afirme que um recurso existe quando há apenas uma intenção ou mock.
- Antes de pedir ajuda ao usuário, conferir o código e histórico: não solicitar novamente informações que constem nos documentos.
- Use [docs/ROADMAP.md](docs/ROADMAP.md) como lista priorizada, não como autorização para construir tudo de uma vez.

## Fundação v6 (não confundir com Food final)

A nova criação de empresa grava workspace isolado e vazio na mesma transação SQLite; cadastros legados podem ser preparados por rota administrativa idempotente. O status `ready` corresponde somente à infraestrutura técnica; ainda não há tela/serviço de pedidos, mesas funcionais, PDV ou impressão. Consulte [docs/WORKSPACE_PROVISIONING.md](docs/WORKSPACE_PROVISIONING.md). Sem CI remoto e E2E verde no HEAD, não fazer merge de implementação não homologada.
