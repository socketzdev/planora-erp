# Skills recomendadas para manter o Planora (pesquisa de 17/11/2026)

> **Guia de seleção, não de instalação automática.** Repositório privado, tecnologias e políticas obrigatórias em [../AGENTS.md](../AGENTS.md). O código existente é a fonte da verdade; uma skill externa não pode alterar arquitetura, instalar dependências, fazer deploy ou executar comandos com segredos sem revisão.

## Conjunto pequeno e coerente

| Skill / referência | Fonte primária | Aplicação aprovada |
|---|---|---|
| `apple-design` | [emilkowalski/skills](https://github.com/emilkowalski/skills) | Critérios de legibilidade, espaçamento, hierarquia e polimento do Superadmin branco com verde como acento |
| `emil-design-eng` | [emilkowalski/skills](https://github.com/emilkowalski/skills) | Microinterações discretas, tempos de animação e estados de feedback; respeitar `prefers-reduced-motion` |
| `vercel-react-best-practices` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | Performance dos componentes React, renderizações, carregamento e redução de JS; selecionar apenas regras pertinentes ao React/Vite, sem migrar para Next.js |
| `web-design-guidelines` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | Auditoria de UX/acessibilidade: foco, rótulos, contrastes, formulários, estados de erro e responsividade |
| Playwright (dependência existente) | [Playwright docs](https://playwright.dev/docs/intro) | Evidência de testes reais com navegadores e API local isolada, sem nova dependência/skill executável |
| OWASP REST Security Cheat Sheet | [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) | Segurança de endpoints, autenticação, autorização, segredos fora de URL, erros e logs; fonte normativa de revisão, não script executável |

## Instalação manual opcional para um agente local

**Primeiro examinar a versão exata do código da skill e as permissões dos scripts.** O comando de instalação executa código de terceiros e não pertence ao CI. Exemplos fornecidos pelos mantenedores:

```bash
npx skills@latest add emilkowalski/skills --skill apple-design
npx skills@latest add emilkowalski/skills --skill emil-design-eng
npx skills@latest add vercel-labs/agent-skills --skill vercel-react-best-practices
npx skills@latest add vercel-labs/agent-skills --skill web-design-guidelines
```

Não foi feita instalação ou execução desses comandos por este documento. Selecionar um commit/tag revisado em uso real e reavaliar alterações de upstream antes de instalar.

## Como aplicar à revisão sem criar funcionalidades Food

1. **Segurança (P0):** auditar rotas `/api/auth/*`, `/api/admin/*`, `/api/team/*`, matriz RBAC e logs de tokens. Executar testes HTTP negativos e positivos. Não declarar pentest independente.
2. **Confiabilidade (P0):** usar testes Node, Playwright Chromium/compat, recovery SQLite, build TypeScript, auditoria de dependências e pipeline CircleCI **no SHA específico**.
3. **Superadmin (P1):** aplicar Apple Design, Design Engineering e Web Design Guidelines para corrigir apenas bugs visuais e de acessibilidade que possam ser reproduzidos. Layout branco puro; nunca colocar Food operacional no menu nem mockar dados financeiros.
4. **React/Vite (P1):** usar React Best Practices nas telas reais para localizar requests redundantes, renders extras, componentes pesados e erros de loading. Manter lazy loading existente quando benéfico.
5. **Release (P0):** não fazer merge em `main` só com aprovação visual ou teste estático. Exigir CI final, revisão e gates de [PRODUCTION_READINESS_2026-11-17.md](PRODUCTION_READINESS_2026-11-17.md).

### Resultados conhecidos dessa rodada

A prévia de convite anteriormente usava token bearer em URL HTTP. A correção na branch da PR #127 muda para `POST /api/team/invitations/preview` com JSON e Origin exata, alinhada à orientação da OWASP sobre não enviar tokens em URLs. Testes e documentação foram atualizados, mas a **nova HEAD ainda precisa de execução verificada**; nenhum dado de produção foi usado.

## Limites

Skills não substituem profissional de segurança, auditoria WCAG com tecnologia assistiva, restore drill offsite nem homologação TLS/servidor real. Reavaliar licenças, versões, mantenedores e segurança de dependências externas antes de incorporar qualquer skill ao fluxo de trabalho.
