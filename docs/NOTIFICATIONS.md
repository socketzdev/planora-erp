## Avaliação inicial no cadastro de empresa

Quando um proprietário cria uma empresa com plano, o evento `subscription.trial_started` gera notificações financeiras na mesma transação. Apenas proprietários ativos com a preferência financeira habilitada recebem; replay idempotente não gera nova notificação. Uma falha na inserção reverte também o cadastro e a avaliação. Os avisos são internos e não enviam mensagens externas.

# Central de notificações do Superadmin

**Implementação:** branch `feat/superadmin-notification-center-20261120`, revisão de 20/11/2026. Escopo: **apenas Superadmin do Planora**. A caixa de entrada recebe eventos reais da plataforma, persistidos no SQLite. Não cria um sistema de notificações de pedidos, funcionários de empresas, clientes ou Planora Food.

## Uso e interface

- O ícone de sino de `src/components/app-header.tsx`, antes desabilitado, abre `NotificationCenter`, composto com `Sheet`, `Tabs`, `Select`, `Switch`, `Button`, `Badge`, `Separator` e `Skeleton` shadcn/Radix. O Sheet é responsivo, ocupa a largura móvel, tem título/descrição acessíveis, contador de não lidas e estados de carregamento, vazio e falha.
- Abas **Todas**, **Não lidas**, **Arquivadas**, **Ajustes**. Filtro por categoria, paginação, leitura individual, leitura de todas, arquivamento individual, arquivar lidas, restauração e preferências por conta.
- As notificações oferecem navegação interna validada às áreas de Empresas, Equipe, Financeiro e Segurança. A notificação de empresa usa o `companyId` do servidor para abrir seus detalhes. Clique abre destino e marca leitura, sem manipular sessão ou permissão.
- O contador consulta a API a cada **30 segundos**, ao abrir a central e ao retomar foco/visibilidade. Isso é **polling**, não WebSockets nem push em tempo real. Pode haver atraso de até 30 segundos.
- Sem dados fictícios, sem preencher histórico retroativo e sem efeitos sonoros. Antes da primeira atividade nova, a caixa de entrada fica vazia.

## Banco e operação

`server/db.mjs` inclui **migração v16 aditiva**, compatível com banco existente (v15). Cria:

| Tabela | Função |
|---|---|
| `platform_notifications` | Um registro por destinatário + evento, `UNIQUE(recipient_id,event_key)`, título/mensagem curtos, categoria, navegação permitida, `read_at` e `archived_at`; referência a `users(id)` com `ON DELETE CASCADE` |
| `platform_notification_preferences` | Preferências individuais `companies`, `team`, `billing`; categoria `security` é sempre obrigatória |

Os criadores de eventos chamam `server/notifications.mjs` dentro das **mesmas transações** que inserem os eventos de auditoria. Se a ação reverter, a notificação reverte. Um ID de auditoria/aviso pré-existente torna a entrega idempotente, evitando mensagens duplicadas em retries.

Retenção: `pruneNotifications` remove entradas com mais de **180 dias** na limpeza `pruneOldData`, executada na inicialização e a cada 15 minutos durante a operação da API, mesmo sem tráfego de autenticação. Respostas antigas de consulta não sobrescrevem uma atualização mais recente do contador. Isso não altera `admin_audit`, `billing_events` ou outros registros canônicos. Notificações antigas não podem ser tomadas como arquivo de auditoria definitivo.

### Gatilhos reais implementados

| Categoria | Origem e eventos |
|---|---|
| Empresas | `admin.company_created`, `admin.company_updated`, `admin.company_status_changed`, `admin.company_workspace_provisioned`, `admin.company_timezone_updated` |
| Equipe | `platform.admin_granted`, `platform.admin_role_changed`, `platform.admin_revoked`, `platform.invitation_created`, `platform.invitation_accepted`, `platform.invitation_revoked` |
| Financeiro | `subscription.trial_started`, `subscription.courtesy_granted`, `subscription.canceled`, `subscription.expired`, `subscription.grace_extended`, `billing_plan.created`, `billing_plan.updated`, `billing_plan.archived` e fila real `billing_recovery_notices` (vencimento, recuperação, suspensão) |
| Segurança | `auth.password_changed`, `auth.mfa_enabled`, `auth.mfa_disabled`, `auth.mfa_recovery_rotated`, `auth.sessions_revoked` |

**Destinatários:** eventos de empresas/equipe para os Superadmins ativos com preferência habilitada; financeiros somente para proprietários ativos; eventos de segurança **apenas para a própria conta**. Ao desativar uma categoria, os avisos já recebidos permanecem, e futuras entregas dessa categoria são silenciadas. Não é permitido desligar alertas de segurança.

Os textos publicados são **modelos estáticos**, não carregam senha, telefone, token de convite, MFA, dados financeiros ou detalhes de auditoria que possam conter PII.

## API

Todas as rotas exigem sessão ativa `role=superadmin`, revalidada no servidor; o ID do destinatário é retirado da sessão, **nunca do corpo da requisição**. O cargo `viewer` pode ler/arquivar apenas as suas próprias notificações e ajustar preferências pessoais, mas não ganha privilégios administrativos.

| Método | URL | Resultado ou corpo |
|---|---|---|
| GET | `/api/admin/notifications?filter=all&category=all&page=1&limit=20` | Lista paginada, total, contador, página; `filter=all/unread/archived`; `category=all/companies/team/billing/security`; limite 10, 20 ou 50 |
| GET | `/api/admin/notifications/count` | `{unread: number}` |
| GET | `/api/admin/notifications/preferences` | `{preferences:{companies,team,billing,security}}` |
| PATCH | `/api/admin/notifications/preferences` | `{companies:boolean,team:boolean,billing:boolean}` |
| POST | `/api/admin/notifications/bulk` | `{action:"read_all"}` ou `{action:"archive_read"}` |
| PATCH | `/api/admin/notifications/:uuid` | `{action:"read"}`, `{action:"archive"}` ou `{action:"restore"}` |

Todas as mutações exigem `Origin` exata e JSON. Os filtros são validados e parametrizados. Nunca usar IDs passados pelo cliente como destinatário. IDs de registros de outra conta são ignorados, sem revelar se existem. A caixa de entrada **não é um canal externo de entrega**: a fila de cobrança continua sem disparar WhatsApp, e-mail ou push.

## Qualidade, privacidade e testes

- Testes Node em `tests/notifications.test.mjs`: migração v16 em DB novo e legado, sessão/role/origin, deduplicação, destino isolado por conta, filtros/paginação, preferências obrigatórias de segurança, leitura e arquivo em lote, triggers de equipes/licenças, retenção.
- E2E Playwright em `tests/e2e/notifications.spec.ts`: o sino, empresa real originando aviso, leitura/arquivo/restauração, preferências no mobile e bloqueio de desativação de segurança.
- Comandos previstos: `npm ci`, `npm test`, `npm run build`, `npm run lint`, `npm run test:e2e`, e verificar **CircleCI no HEAD exato**.
- **Limitação desta implementação:** sem execução confirmada de testes, build ou CircleCI nesta branch, pois o sandbox Vercel havia atingido o limite 402 e o clone Git direto não estava acessível. Revisão estática de código não substitui homologação.

## Skills pesquisadas

Foram estudadas diretamente as skills públicas de `shadcn-ui/ui` (`skills/shadcn/SKILL.md` e `rules/composition.md`), `vercel-labs/agent-skills` (`react-best-practices`, `web-design-guidelines`) e `novuhq/skills` (`inbox-integration`). O Novu foi usado como referência de funcionalidades de Inbox, **não instalado nem conectado**, por exigir serviço e identificador externos. Preferência por componentes shadcn já presentes e persistência SQLite do próprio Planora.
