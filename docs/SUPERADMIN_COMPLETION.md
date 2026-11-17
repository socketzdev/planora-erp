# Status atualizado após QA de identidade (17/11/2026)

**Fonte de verdade atual:** [SUPERADMIN_RELEASE_GATE_2026-11-17.md](SUPERADMIN_RELEASE_GATE_2026-11-17.md). A PR #127 encontra-se **aberta, pronta para revisão (não draft), porém não integrada**. Seu conteúdo funcional foi homologado em sandbox no SHA `6a0de7cd` (67/67 Node e 43/43 E2E), e o teste focal `tests/production/invite-identity.test.mjs` foi executado posteriormente (**1/1 PASS em Node 24.22.3**). CI remoto da HEAD, domínio real, backup externo e revisão independente seguem pendentes; **produção NO-GO**. As seções abaixo são histórico de rodadas anteriores e não devem prevalecer sobre esta atualização.

---

# Superadmin: estado de fechamento da fundação (17/11/2026)

> Estado real do código, não um certificado de produção. O módulo administrativo está em **PR #127 (draft)**, ainda sem merge na `main`. Não declarar “Superadmin 100% homologado” ou “pronto para clientes” sem cumprir os gates abaixo.

## Recursos implementados

- Login com sessão HTTP-only, revogação e MFA TOTP opcional, códigos de recuperação e QR local.
- Painel Superadmin com números calculados do SQLite, crescimento, empresas recentes e auditoria resumida; sem faturamento simulado.
- Criação de empresa idempotente com nome/telefone essenciais e provisionamento transacional de workspace técnico vazio.
- Listagem server-side paginada, busca e filtro ativo/inativo, CSV restrito ao Superadmin e link de contato WhatsApp manual.
- **Edição de cadastro** de empresa: nome e telefone, inclusive remoção do telefone; PATCH restrito e transacional.
- **Histórico administrativo por empresa**: eventos do próprio `admin_audit`, com responsável, data e paginação; sem expor detalhes sensíveis.
- Ativação/desativação de empresa, trilhas de auditoria, visão estrutural do isolamento e retry de workspace legado.
- Administração de equipe com convites revogáveis de uso único, roles por empresa, bloqueio de escalada de privilégios e usuários sem bypass Superadmin para recursos privados.
- Interface atual React/Vite + shadcn, branca, com tons de verde como acento. Edição usa modal com confirmação de gravação, validação de entrada e feedback de falha.

## Novos contratos v7 de gestão administrativa

- `PATCH /api/admin/companies/:id` aceita pelo menos um campo entre `name`, `phone` e `status`, somente Superadmin, Origin exata e JSON. Não altera `company_id`, `setup_status` ou vínculos de tenant. Mudanças reais apenas geram eventos.
- `GET /api/admin/companies/:id/activity?page=1&limit=10` lista eventos admin escopados por empresa, máximo 50 por página, sem `details_json`. Nunca autoriza membro comum.
- A UI possui `EditCompanyDialog` e `CompanyActivityHistory`, abertos a partir da lista e modal Estrutura.

Veja [API.md](API.md), [TEAM.md](TEAM.md), [TENANCY.md](TENANCY.md) e [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Homologação local executada (17/11/2026)

Na branch v5-v7 da PR #127, código funcional validado até \`2d5364b7df6a1c73c0380745daa3f6d5c7c462c6\`, em Vercel Sandbox **Ubuntu 26.04.1 / Node 24.22.3** com cópia completa de **159 arquivos**, incluindo binário .webp original.

| Gate | Resultado executado |
|---|---|
| npm ci --no-audit --no-fund | **PASS** |
| npm test | **58/58 PASS** |
| npm run test:stress | **1.300.000 verificações** em 7/7 testes Node, 0 falhas, 9,1 s |
| npm run build | **PASS**, TypeScript e Vite |
| npm audit --omit=dev --audit-level=high | **PASS**, 0 vulnerabilidades reportadas |
| npm run test:e2e | **30/30 PASS**, Playwright Chromium real, 58,4 s |
| npm run benchmark:admin | **PASS**, visão geral com 100.000 empresas sintéticas em 55,70 ms e listagem paginada em 0,24 ms em SQLite de memória (uma execução, sem rede) |
| GitHub Actions na HEAD validada | **Ainda bloqueado**: run 44074149155 terminou failure, ambos jobs com steps=[] |

**Atenção à contagem:** 1.300.000 são verificações determinísticas de propriedades/rejeições, NÃO 1.300.000 casos E2E independentes nem usuários concorrentes. O Playwright executou 30 casos separados, incluindo 16 novos de API e 6 de viewport/resiliência, sobre backend real e banco descartável. O teste de concorrência foi de 20 requisições simultâneas de cadastro idempotente. Testado dashboard/lista sem overflow em 320, 390, 768, 1440px; modal via Escape e falhas de rede.

O Chromium do sandbox anterior Amazon Linux apresentava problema de entrada de texto. A homologação atual foi repetida em **Ubuntu** com Chromium funcional e resultou 30/30 verde. Logs do comando e a metodologia estão documentados em [HOMOLOGATION_SUPERADMIN_2026-11-17.md](HOMOLOGATION_SUPERADMIN_2026-11-17.md).

## Pendências obrigatórias antes de produção

1. **Desbloquear o CI GitHub/CircleCI e obter jobs reais executados e verdes**, sem ignorar checks, depois revisar o merge da PR #127.
2. Exercitar restauração de uma **cópia real** de SQLite persistente, rollback e concorrência multiprocesso com dados representativos. Os testes de backup existentes usam DB de teste, não dados reais.
3. Testes de carga com rede/disco/usuários simultâneos, observabilidade, infraestrutura HTTPS/proxy e backup offsite.
4. Avaliação WCAG abrangente/tecnologia assistiva, pentest independente, controle de identidade dos convites e revisão de segurança de produção.
5. Se o escopo inclui SaaS financeiro: planos, assinaturas, cobrança e pagamentos **não foram implementados**. Não exibir faturamento fictício.

**Sem invenções:** `setup_status=ready` significa workspace **técnico** preparado, não catálogo, mesas, PDV, comanda ou impressão do Food. WhatsApp é apenas click-to-chat, não autenticação por WhatsApp oficial. Não inferir receitas/lucro de empresas cadastradas.

## Próxima etapa segura

Quando todos os gates de testes acima passarem, revisar PR #127 para merge controlado. Depois implementar o catálogo Food em módulos novos com `company_id` obrigatório e permissão explícita a cada operação. Não mover `main` ou declarar produção durante a homologação.
