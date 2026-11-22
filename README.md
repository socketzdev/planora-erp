> **Planora Food, etapa 3 (PR #176):** estoque de ingredientes, fichas técnicas, baixa transacional, devolução controlada antes do preparo e relatórios de 7/30 dias foram adicionados à branch de revisão. Sem testes completos, sem produção e sem merge. Consulte [docs/FOOD_PHASE3_2026-11-21.md](docs/FOOD_PHASE3_2026-11-21.md).

> **Planora Food fase 2 (PR #176):** caixa manual com pagamentos parciais, turnos e conferência. Não há integração bancária, fiscal ou homologação da impressora. Leia [docs/FOOD_PHASE2_2026-11-21.md](docs/FOOD_PHASE2_2026-11-21.md). PR rascunho sem merge.

> **Planora Food está em desenvolvimento na PR `feat/food-operations-foundation-20261121`**. A fundação de mesas, comandas, garçom offline, entregador e impressão não fiscal deve ser avaliada antes de qualquer publicação. Não confundir com emissão de NFC-e, PDV pago ou homologação física de impressoras. Ver [docs/FOOD_ARCHITECTURE_2026-11-21.md](docs/FOOD_ARCHITECTURE_2026-11-21.md).

## Login WhatsApp por código (PR #127, v7)

O Planora agora possui código para **vincular o número com senha + MFA e confirmar OTP real enviado pela API oficial Meta**, e permite entrar pelo número verificado. **A integração fica desativada sem credenciais Meta e template AUTHENTICATION aprovado**; envio real, custos, CI remoto e produção ainda não foram homologados. O login por e-mail/senha continua como alternativa. Veja [guia](docs/WHATSAPP_AUTH.md).

# Planora

**ERP SaaS em reconstrução.** Neste momento o repositório entrega uma base de autenticação e um **Superadmin administrativo** com cadastro de empresas, indicadores reais e configurações iniciais. A operação Food **ainda não existe**; o isolamento, as equipes e a preparação técnica de workspace por empresa já existem na branch v4/v5/v6.

> 🤖 **Outra IA vai trabalhar aqui? Comece por [AGENTS.md](AGENTS.md), [docs/README.md](docs/README.md) e [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md).** Esses arquivos explicam toda a arquitetura, decisões, limites e próximos passos.

## Implementado

- Login com e-mail/senha (scrypt), sessão segura via cookie HttpOnly, papéis `user` e `superadmin`, MFA TOTP opcional com QR Code local e recuperação.
- Dashboard Superadmin: KPIs do SQLite, tendências mensais/semanais, empresas recentes, atividade auditada; sem métricas monetárias fictícias.
- Empresas: cadastro transacional/idempotente com **workspace vazio provisionado automaticamente (v6)**, defaults, busca, status, paginação e auditoria. O status `ready` indica a estrutura técnica, não Food funcionando.
- **Isolamento multiempresa v4 + equipes v5 + preparação v6**: vínculo explícito, autorização no backend, cargos proprietário/gerente/garçom/caixa, convites temporários por link manual, onboarding de conta com senha, revogação de acesso, área Minha empresa e gestão no modal **Estrutura** do Superadmin. Consulte [docs/TENANCY.md](docs/TENANCY.md), [docs/TEAM.md](docs/TEAM.md) e [docs/WORKSPACE_PROVISIONING.md](docs/WORKSPACE_PROVISIONING.md).
- Navegação: `/superadmin`, `/superadmin/companies`, `/superadmin/security`, `/superadmin/integrations`; menu shadcn/Efferd 3 responsivo, branco com verde como acento.
- Integrações gratuitas de Superadmin: link manual WhatsApp para telefones completos e exportação CSV protegida para Excel/Google Sheets. **Não** é API do WhatsApp nem sincronização OAuth. Veja [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
- Banco SQLite WAL com migrações aditivas, backup online criptografado AES-256-GCM, verificação e restauração para caminho novo.
- Testes HTTP/SQLite, unitários e Playwright; scripts de benchmark e deploy exemplo com Caddy.

**Não implementado:** ERP Food operacional, ações de mesas, comandas, PDV, estoque, impressão, cobrança recorrente real com gateway, agente de IA, aplicativo móvel nativo. **Implementado como controle interno:** licenças, avaliações e catálogo de planos sem processamento real de pagamentos. O isolamento v4/v5/v6 é lógico, não segregação física nem API de pedidos. Convites exigem compartilhamento manual, sem verificação de e-mail de novos usuários. `status=active` é somente o status do cadastro.

## Tecnologias

Frontend: **React 19, TypeScript, Vite 8, Tailwind 4, shadcn/ui radix-nova, Radix, Lucide e Recharts**. Backend: **Node.js ESM**, API nativa HTTP, **`node:sqlite`**, SQLite/WAL. Node **24 recomendado** (`>=22.16 <25`).

## Rodar localmente (Fedora/Linux)

~~~bash
git clone https://github.com/socketzdev/planora-erp.git
cd planora-erp
npm ci
npm run auth:setup
npm run auth:create -- admin@exemplo.com
npm run auth:grant-superadmin -- admin@exemplo.com
~~~

Os comandos de criação de usuário e promoção pedem os dados necessários/operam no banco local. Use **um e-mail e senha seus**, não o exemplo literal. `auth:setup` só é usado no primeiro acesso; se `.env` já existir, **não sobrescreva**. Promover superadmin encerra sessões existentes.

Abra dois terminais na pasta do projeto:

~~~bash
# Terminal 1
npm run dev:api
# Terminal 2
npm run dev
~~~

Acesse **http://localhost:5173**. API local padrão: `127.0.0.1:8787`, com proxy Vite em `/api`. Se mudar o host/origin, configure `APP_ORIGIN` de forma **exata**; o servidor rejeita mutações de outras origens.

## Validar alterações

~~~bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev --audit-level=high
npx playwright install chromium
npm run test:e2e
~~~

Para operações de banco e desempenho: `npm run benchmark:admin`. Não execute Playwright com servidor de desenvolvimento já ocupando as portas **5173/8787**; ele sobe seus próprios processos e banco **temporário**.

**Evidência funcional mais recente (17/11/2026):** em Linux/Node24 isolado, **60/60 testes Node, 39/39 Playwright + 4/4 smoke multi-engine, 4/4 recovery, build e auditoria sem vulnerabilidades de produção reportadas**. Uma bateria separada executou **1.300.000 verificações determinísticas** (não E2E independentes). Em uma alteração posterior da mesma branch, `npm run test:production` passou **8/8** e a regressão relacionada `admin-hardening/api/security-remediation/tenancy` passou **18/18**. A execução CircleCI **verificada como verde foi a do commit anterior `9a49d701cd`**, ainda não a HEAD atual. Não afirmar novo CI remoto verde, merge na `main` nem produção hospedada. Relatórios: [homologação ampliada](docs/HOMOLOGATION_CIRCLECI_EXTENDED_2026-11-17.md) e [produção](docs/PRODUCTION_READINESS_2026-11-17.md).

## CI gratuito (CircleCI Free)

O arquivo [`.circleci/config.yml`](.circleci/config.yml) configura **um único job** com `npm ci`, testes Node, build TypeScript/Vite, `npm audit` e Playwright/Chromium. O job usa a imagem oficial do Playwright **1.65.1** já com browsers instalados e um executor Docker Medium para evitar problemas de memória do navegador.

O CircleCI Free oferece **30.000 créditos/mês** e não exige cartão; quando esgotados, os builds privados param até a renovação. **A integração CircleCI já foi autorizada pelo proprietário e passou no commit `9a49d701cd`; a HEAD mais nova ainda precisa ser confirmada.** O workflow antigo GitHub Actions foi **retirado nesta branch da PR #127**, por decisão do proprietário em 19/11/2026. O CI oficial passa a ser **somente CircleCI**; a `main` só recebe essa remoção após merge aprovado.

Consulte [docs/CIRCLECI.md](docs/CIRCLECI.md) para conectar o GitHub privado, habilitar o projeto e acompanhar os resultados.

## Backup e recuperação

~~~bash
npm run backup:setup
npm run backup:create
npm run backup:verify -- backups/NOME.encrypted
npm run backup:restore -- backups/NOME.encrypted /tmp/planora-restaurado.sqlite
~~~

A chave de backup é separada da chave MFA. A ferramenta recusa sobrescrita de backup e restaura para arquivo novo; automatizar offsite/retention/restore drill ainda é responsabilidade de operação. **Faça backup antes de migrations**.

## Documentação completa

Comece pelo **[índice de documentação](docs/README.md)**. Ele referencia produto, arquitetura, mapa de arquivos, banco, API, segurança, interface, design system, desenvolvimento, CI, testes, deploy, recuperação, troubleshooting, decisões e roadmap.

**Status de lançamento:** beta local do Superadmin. Nenhum deploy público ou homologação de segurança foi atestado por este README.

## Segurança pré-produção (não implantada)

O backend em modo produção exige proxy HTTPS, `AUTH_HOST` somente loopback (`127.0.0.1` ou `::1`) e chave MFA válida. Os exemplos versionados incluem [serviço systemd da API](deploy/planora-api.service), [template de ambiente sem segredos](deploy/planora.env.production.example) e [Caddy HTTPS](deploy/Caddyfile.example).

```bash
npm run test:production
# Depois de publicar em domínio HTTPS legítimo:
npm run smoke:production -- https://DOMINIO_CONTROLADO
```

Esses testes **não substituem** domínio real com TLS, backup offsite, restore drill, monitoramento, auditoria independente ou regras LGPD. Veja [docs/PRODUCTION_READINESS_2026-11-17.md](docs/PRODUCTION_READINESS_2026-11-17.md).
