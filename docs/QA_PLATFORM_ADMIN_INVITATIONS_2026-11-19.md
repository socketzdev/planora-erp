# QA • Convites administrativos • 19/11/2026

Ambiente: sandbox isolado Vercel com Node.js **24.22.3**, SQLite nativo, Vite/TypeScript, Playwright Chromium. Branch `feat/platform-admin-invitations-shadcn-20261119`, derivada da PR #130. Não é execução do CircleCI e **não houve migração em base de produção**.

| Verificação | Resultado |
| --- | --- |
| `node --test tests/platform-invitations.test.mjs` | **8/8 PASS** |
| `npm test` | **118/118 PASS** |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:recovery` | **4/4 PASS** |
| `npm run test:stress` | **7/7 PASS** |
| `CI=true npx playwright test tests/e2e/platform-team.spec.ts tests/e2e/platform-invitations.spec.ts --workers=1` | **2/2 PASS** |
| `CI=true npx playwright test --workers=2` | **PASS (exit code 0)**, 47 arquivos/casos estimados pelo suite count anterior; relatório detalhado da execução indisponível após parada do sandbox |
| `npm run build` | **PASS** TypeScript/Vite, 2101 módulos |
| `npm run lint` | **PASS** ESLint |

Casos cobertos: somente proprietário ativo cria/revoga convite; confirmação de senha, Origin, JSON estrito, limites; token SHA-256 sem texto bruto; OTP com HMAC, taxa/expiração/tentativas; signup real simulado por provedor de teste injetado, não Meta real; login e MFA para conta existente; reemissão invalidando token antigo; revogação/expiração; contas inativas, membro de outra conta, owner removido, auditoria sem segredos. E2E da interface shadcn cria o convite, extrai o link temporário e aceita com conta existente, recebendo papel de leitura.

A primeira execução dos E2E integrais falhou por reutilizar nome de banco temporário; foi corrigido com UUID único por execução em `playwright.config.ts`. Outra execução encontrou seletor do botão legado **Adicionar administrador**, renomeado na UI para **Vincular conta existente**. Corrigido e validado 2/2 nos fluxos dirigidos, seguido por **execução integral com exit code 0**.

**Pendências de homologação**: CircleCI remoto não confirmado; credenciais Meta reais, template de entrega, HTTPS/host, backup offsite/restauração e monitoramento, revisão humana do modelo de identidade e cadastro administrativo. A integração Meta não foi chamada nos testes simulados.
