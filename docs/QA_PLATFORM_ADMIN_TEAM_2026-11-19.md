# QA • Equipe administrativa do Planora (19/11/2026)

Escopo: **PR #130**, branch `feat/platform-admin-team-shadcn-20261119`, **empilhada sobre a PR #129**, não em `main`. **Ambiente:** sandbox isolado Vercel, diretório `/vercel/planora`, Node.js **24.22.3**, testes de servidor com SQLite nativo, frontend Vite e Playwright Chromium, Firefox, WebKit. A base é descartável; **nenhum banco vivo foi migrado**, nenhum pedido Food foi criado.

## Execuções efetivas

| Comando | Resultado |
| --- | --- |
| `for f in server/*.mjs; do node --check "$f" || exit 1; done` | PASS |
| `npm test` | **110/110 PASS** |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:recovery` | **4/4 PASS** |
| `npm run test:stress` | **7/7 PASS** (1.300.000 probes de stress declarados pelo runner) |
| `CI=true npx playwright test --workers=2` | **46/46 PASS**, inclui E2E novo de grant/viewer/revoke |
| `CI=true npm run test:compat` | **4/4 PASS** (Chromium desktop, Firefox desktop, WebKit desktop, Chromium mobile) |
| `npm run build` | PASS TypeScript + Vite, 2099 módulos |
| `npm run lint` | PASS |
| `npm audit --audit-level=moderate` | PASS, **0 vulnerabilidades detectadas** pelo npm audit |

### Correções decorrentes dos testes

- Inicialmente **3 regressões** indicaram arrays de migrações v1–v10, sem refletir a nova migração **v11**. Os três testes Node foram atualizados (e a asserção do teste de recovery). Depois: **110/110**.
- Primeiro E2E adicional falhou por um localizador ambíguo do título "Empresas"; o retry reaproveitou a conta promovida da tentativa anterior. Corrigidos seletor exato e fluxo de teste seguro para reexecução. Depois: **1/1 E2E direcionado** e **46/46 E2E integral**.
- Após mensagens de falha não aparecerem dentro do modal de confirmação, o erro passa a ser mostrado também no próprio diálogo. Build e E2E integrais aprovados após a correção.
- A página de empresas, seus detalhes, o dashboard e a navegação agora respeitam `viewer` escondendo mutações. A API sempre nega ações não autorizadas independentemente da interface.

## Segurança e limites

- Os cenários verificam autorização independente de tenant, dono como único editor da equipe de plataforma, senha atual, Origin, validação de corpo, bloqueio de autoalteração/último owner, auditoria, revogação imediata de sessão e migração preservando dados.
- Alterações de equipe administrativa são disponíveis **somente para contas ativas já provisionadas**. O app não fornece criação pública/convite de administradores; a verificação de identidade e credenciais para essas contas ainda depende de um processo externo confiável.
- O resultado aqui é de **sandbox local e navegadores de teste**, não homologação do ambiente de produção. **CircleCI oficial verde para o SHA final não foi confirmado.** Sem merge até passar nos gates de `AGENTS.md`; Meta Cloud API real, HTTPS/host, backup offsite, monitoramento e revisão de segurança ainda são necessários para operar comercialmente.
- A PR #129, base desta implementação, também precisa ser aprovada antes de integrar esta feature em `main`.

Referências: [PLATFORM_ADMIN_TEAM.md](PLATFORM_ADMIN_TEAM.md), [TEAM.md](TEAM.md), [API.md](API.md), [AI_HANDOFF.md](AI_HANDOFF.md).
