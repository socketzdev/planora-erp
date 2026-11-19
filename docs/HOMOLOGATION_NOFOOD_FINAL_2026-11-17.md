# Homologação final da fundação Planora, sem Food operacional

**Data:** 17/11/2026  
**Pull request:** [#127](https://github.com/socketzdev/planora-erp/pull/127)  
**Branch:** `feat/team-and-workspace-foundation-v6-20261117`  
**Snapshot de QA amplo (frontend/backend):** `548c02f65b4e62ea0c400d4af9cca9d1755ed8e7`. **Correção posterior e testes isolados de backup:** `eee3f04c122d22083865e4e42eded824866c058d` (ver adendo abaixo). Não atribuir os testes anteriores à HEAD posterior.  
**Ambiente:** Vercel Sandbox isolado, Linux/Node.js **24.22.3**, base SQLite e credenciais sintéticas, sem conexão a clientes reais. Cópia do projeto preparada fora de produção.

## Adendo de hardening do backup, sem Food (17/11/2026)

**Código final de backup testado:** `eee3f04c122d22083865e4e42eded824866c058d` (nova documentação posterior, sem mudanças funcionais). `server/backup.mjs` abandonou a sequência insegura de criar `wx`, fechar e reabrir com `w` para escrever backup e restore. A cópia agora é feita pelo mesmo `FileHandle` aberto exclusivamente (`wx`, modo 0600, `sync`), com remoção de arquivo parcial quando a escrita falha. `tests/backup.test.mjs` ganhou teste de overwrite e symlink de destino, sem tocar na origem.

**Execução independente pós-correção:** Vercel Sandbox Linux, Node.js 24.22.3, DB sintético, nova cópia dos módulos atuais obtida diretamente do repositório GitHub.

- `node --test tests/backup.test.mjs tests/persistence-hardening.test.mjs`: **4/4 PASS**, incluindo recusa de symlink/arquivo preexistente, integridade criptográfica, WAL e restauração;
- `node --test tests/stress/recovery-concurrency.test.mjs`: **4/4 PASS**, WAL/backup/restauração e múltiplos processos;
- `node --test tests/stress/superadmin-million.test.mjs`: **7/7 PASS**, 1.300.000 verificações determinísticas.

**Importante:** a bateria anterior `npm test` **63/63**, `Playwright` **43/43**, browsers **4/4**, build e audit de dependências foi executada antes da mudança de `server/backup.mjs`. Como a mudança é isolada em backup e teste, a nova bateria direcionada valida a área afetada, **mas não representa uma reexecução integral de `npm test` ou CircleCI na última HEAD**. Os 134 hashes verificados cobriam o snapshot de QA amplo anterior; a nova cópia foi obtida diretamente por arquivos do GitHub, sem claim de 134 hashes posteriores. GitHub Actions de `eee3f04...` falhou sem executar nenhum step (`steps=[]` nos dois jobs). CircleCI privado da HEAD final segue sem status verificável.

## Resultado observável

| Verificação executada | Resultado |
|---|---|
| Integridade de arquivos: Git blob SHA-1 de `src/`, `server/`, `tests/`, `scripts/`, `deploy/`, `public/` e configurações principais | **134/134 correspondentes à branch**, 0 ausentes/divergentes |
| `npm test` (Node, HTTP, auth, Superadmin, migrações, UI estática) | **63/63 PASS**, 0 fail |
| `CI=true npm run test:e2e` (Chromium real, API e SQLite efêmeros) | **43/43 PASS**, 0 fail, ~1,4 min |
| `CI=true npm run test:compat` (Chromium desktop, Firefox desktop, WebKit desktop, Chromium mobile) | **4/4 PASS** |
| `npm run build` (TypeScript `tsc -b` + Vite 8) | **PASS**, 2.096 módulos transformados |
| `npm audit --omit=dev --audit-level=high` | **PASS**, 0 vulnerabilidades reportadas no momento da consulta |
| `node --test tests/production/*.test.mjs` | **8/8 PASS**, regras de proxy/TLS configuradas e smoke somente leitura |
| `node --test tests/stress/recovery-concurrency.test.mjs` | **4/4 PASS**, dados sintéticos, WAL/restore/concorrência |
| `node --test tests/stress/superadmin-million.test.mjs` | **7/7 PASS**, **1.300.000 verificações determinísticas**, não 1,3 milhão de sessões HTTP/E2E |
| Suíte backend isolada (13 arquivos `tests/*.test.mjs`) | **53/53 PASS** como confirmação adicional |

A instalação de dependências já estava presente na cópia de QA antes dessa última sequência; **não declarar que `npm ci` foi repetido em um checkout limpo nessa última sequência**. Os 134 hashes de código/testes/configurações foram conferidos por `git hash-object` contra a árvore do commit acima.

## Correções de código e regressões rastreadas

1. **Token bearer fora de URL HTTP:** prévia de convite deixou `GET /api/team/invitations/:token` e usa `POST /api/team/invitations/preview` com JSON `{token}`, `Origin` exata, payload estrito. O link inicial permanece `#invite=TOKEN` no fragmento do navegador. A antiga rota retorna 404. Cliente React, documentação API e testes HTTP foram atualizados.
2. **Acessibilidade:** `SidebarInset` já cria o único elemento `<main>` da página; o `<main>` interno de `src/components/app-shell.tsx` virou `<div>`, preservando scroll e layout e eliminando landmarks duplicados.
3. **Determinismo Playwright:** testes de relatórios/acessibilidade agora aguardam o Superadmin estar autenticado antes de `page.goto`, evitando abortar o POST de login. Teste de atividade seleciona o primeiro item quando duas entradas legítimas da mesma empresa aparecem.
4. Teste E2E de convite verifica explicitamente que o token vai no corpo do POST e **não** em paths de requisição; as regras de RBAC, revogação, expiração e proteção contra CSRF têm casos específicos.

**Histórico dos diagnósticos:** uma tentativa inicial dos testes de backend falhou apenas por faltar `tests/persistence-worker.mjs` na cópia parcial; após incluir a fixture, a bateria completa passou. Na rodada inicial do navegador, três testes de relatórios falharam; a reprodução revelou login interrompido, dois landmarks e seletor ambíguo. Todos foram corrigidos e **a suíte completa de 43 testes passou depois**, sem pular cenários. Uma tentativa adicional de suíte E2E teve conflito com portas 5173/8787 usadas por outra execução simultânea do próprio projeto; a execução final isolada com portas livres passou.

## Escopo congelado por solicitação do proprietário

**Não implementar Planora Food operacional nesta fase.** Não foram criados endpoints ou fluxos operacionais de pedidos, mesas, cardápio, comandas, PDV, cozinha, estoque ou impressão. A infraestrutura técnica v6 (`food_workspaces`, `food_tables`, `food_categories` vazios, quando existentes) é apenas provisão, não operação Food. Continuar focado em SaaS base, Superadmin, autenticação, segurança, CI e documentação até autorização expressa.

## Gates e riscos ainda pendentes

- A PR #127 **permanece aberta e não foi integrada à `main`** neste snapshot. Não fazer merge automático sem revisão e CI remoto verificável.
- Os jobs do GitHub Actions `Quality checks` falham **antes de executar etapas** (`steps=[]`); isso é diferente de testes falhando. CircleCI teve execução verde histórica apenas no commit **`9a49d701cd`**, não há evidência observável nesta revisão de execução CircleCI verde para o SHA final da PR nem para `main`.
- Este documento comprova testes em sandbox, **não** pentest independente, operação em dispositivo físico, deploy/HTTPS com domínio próprio, monitoramento real, runbook de incidentes exercitado, restore offsite ou publicação pronta para clientes.
- Convites para **novos** usuários ainda são posse do link, **não verificação independente da propriedade do e-mail**. Exigir revisão de identidade e distribuição antes de oferecer a clientes externos. O login via WhatsApp OTP **não** existe; WhatsApp click-to-chat não é autenticação.
- Priorizar: (1) CircleCI confirmado no commit final e checks obrigatórios íntegros; (2) revisão e merge controlado; (3) configuração real HTTPS, backup offsite/restauração, monitoramento e política de identidade/privacidade; (4) nova homologação da `main`. **Não iniciar Food até ordem expressa**.

## Skills e referências

Ver [ENGINEERING_SKILLS.md](ENGINEERING_SKILLS.md) para Apple Design, Emil Design Engineering, Vercel React Best Practices, Web Design Guidelines e OWASP; pesquisa documentada, **sem execução automática de instaladores terceiros**. Regras de código e segurança continuam em [../AGENTS.md](../AGENTS.md).
