# Skills de engenharia revisadas para o Planora (17/11/2026)

> **Escopo desta auditoria:** apenas autenticação, Superadmin, usuários, banco, segurança, UI administrativa, testes, infraestrutura e documentação. **Não iniciar Planora Food**, nem adicionar menu/cadastro/mesa/PDV/comanda, nem renomear o produto.

As referências abaixo foram localizadas nos repositórios oficiais dos mantenedores. São **guias de trabalho**, não dependências da aplicação. Pesquisar ou citar uma skill não significa que ela foi instalada no repositório ou executada. Execute apenas código de fontes examinadas, com permissões mínimas e testes.

## Skills prioritárias para este código

| Importância | Skill / fonte oficial | Uso aprovado |
|---|---|---|
| P0 | [Vercel React Best Practices](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices) | Re-render, waterfalls, divisão de bundles, `useEffect` e fluxo browser→API→SQLite. O guia `vercel/react-best-practices` já está disponível como skill no ambiente de revisão desta conversa. |
| P0 | [OWASP Secure Agent Playbook, code-review-security](https://github.com/OWASP/secure-agent-playbook/tree/main/plugins/code-security-skills/skills/code-review-security) | Revisão de autenticação, session cookies, autorização horizontal, dados pessoais, credenciais, SQL, CSRF, rate limits e CI. |
| P0 | [OWASP Secure Agent Playbook, API security](https://github.com/OWASP/secure-agent-playbook/tree/main/plugins/code-security-skills/skills/api-security-review) | Verificar parâmetros, limites de payload, métodos, fluxos de convites e tenant scope; complementar, nunca substituir pentest independente. |
| P1 | [Vercel Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) | Semântica, contraste, estados vazios, responsividade, foco e navegação por teclado. |
| P1 | [Vercel Composition Patterns](https://github.com/vercel-labs/agent-skills/tree/main/skills/composition-patterns) | Componentes React pequenos e orientados por responsabilidade, sem duplicar estado de navegação e loading. |
| P1 | [Emil Kowalski apple-design](https://github.com/emilkowalski/skills) | Identidade Apple-inspired do **Superadmin**: hierarquia, tipografia, fluidez contida, fundo branco e acentos verdes. |
| P2 | [Emil Kowalski emil-design-eng](https://github.com/emilkowalski/skills) | Movimento acessível, transições e detalhes de interação quando funcionalidade estiver testada. |
| Referência | [OWASP Secure Coding with AI](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Coding_with_AI_Cheat_Sheet.html) | Tratar `AGENTS.md`, skills, arquivos de CI e configurações de ferramentas como código sensível; nunca enfraquecer testes para obter sinal verde. |

**Não priorizar `mobile-native` agora:** não há implementação de aplicativo RN/Expo aprovada nesta etapa. **Não instalar skills de terceiros por `npx ...@latest` automaticamente em CI**; revisar conteúdo, licença, proveniência e versão/commit antes de qualquer execução.

## Procedimento recomendado para revisores e agentes

1. Ler `AGENTS.md`, `docs/AI_HANDOFF.md`, `docs/SECURITY.md` e o código da HEAD atual; não confiar somente em memórias ou docs desatualizadas.
2. Mapear a jornada: login/MFA/convite → sessão → API → autorização → SQLite → UI → auditoria.
3. Priorizar ataques sem credenciais, permissão indevida, spoof de Origin, ID de outro tenant, senha/rate limit, backup inválido, arquivo persistente e proxy indevido.
4. Não alterar schema ou dados reais durante auditoria. Use `node:sqlite` de teste, usuários fictícios e arquivos efêmeros.
5. Validar testes Node, produção, estresse, recuperação, typecheck/build e Playwright em Chromium, Firefox, WebKit e mobile. Arquivos estáticos e mocks **não** contam como integração real.
6. Corrigir bugs reais mantendo a interface branca/minimalista. Não substituir ausência de billing por gráficos de receita inventados.
7. Registrar evidência com SHA, comandos, contagens, falhas, limitações e status remoto real. Não fazer merge para `main` apenas porque o diff é `mergeable`.

## Foco desta revisão

- **Backend:** limites de tempo/cabeçalho HTTP explícitos e testes de rejeição a framing ambíguo, sem mudar as rotas públicas.
- **Frontend:** boundary de erro fatal com recuperação manual para não gerar loop automático e landmarks/heading semânticos no login.
- **Superadmin:** página de **relatórios exclusivamente cadastrais**, com dados calculados da API existente, sem prometer faturamento ou pagamentos.
- **QA:** casos Playwright novos para relatórios, responsividade, deep link e teclado.
- **Gates ainda externos:** CI remoto na HEAD, revisão e merge na main, domínio TLS, armazenamento persistente, offsite/restore real, observabilidade, identidade de convites, acessibilidade assistiva e pentest.

Não chamar este processo de certificação de segurança, WCAG AA completa, ou homologação de produção real.
