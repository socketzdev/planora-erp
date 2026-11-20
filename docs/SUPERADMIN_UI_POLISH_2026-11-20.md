# Superadmin · Refinamento visual das páginas secundárias

**Data:** 20/11/2026  
**Branch:** `style/superadmin-visual-polish-20261120`  
**Escopo autorizado:** **apenas apresentação** das páginas Integrações, Segurança da conta, Equipe administrativa e Financeiro. Referências canônicas: Visão geral, Relatórios e Empresas. Não modificar negócio, autenticação, APIs, banco, contratos, campos ou permissões.

## Contrato visual

- Fundo branco puro, com acento verde da marca em pequenas áreas; sem páginas inteiras tingidas.
- Título principal `text-[22px] font-semibold tracking-tight`, descrição em 12 px, alinhados com Empresas e Relatórios.
- shadcn `Card`, `CardContent`, `Button`, `Badge`, `Table`, `Input` e `Select`; raio `rounded-xl` e `border-border/80` em vez de várias versões de painéis grandes.
- Evitar mosaicos de cards do mesmo tamanho sem hierarquia de informação. Tabelas e listagens respondem às tarefas principais, indicadores viram resumo compacto.
- Hover discreto nas linhas e visual neutro para planejamento, sem ações falsas. Cor verde reservada para ações primárias, estado disponível e pequenos acentos.
- Preservar foco por teclado, estados de loading e erro, breakpoints e o comportamento real de cada controle. Não introduzir bibliotecas, rotas ou endpoints.

## Mudanças aplicadas

| Página | Antes | Depois |
|---|---|---|
| **Integrações** | Dois cards grandes com descrições em caixas extras, mais três cards independentes para recursos futuros | Um painel com duas ações reais lado a lado, separadas por divisória; recursos planejados viraram linhas simples em outro painel. Links CSV e WhatsApp continuam reais |
| **Segurança** | Hero verde alto, três cards idênticos e botões de navegação pill | Status de MFA em faixa baixa com gradiente mínimo; resumo em um `Card` dividido em três colunas; navegação de seção retangular e discretos painéis de configurações |
| **Equipe administrativa** | Três cartões KPI grandes e repetitivos antes da tabela | Indicadores em um resumo horizontal único; tabela shadcn com avatar inicial discreto, cabeçalho neutro; seções de permissões e auditoria mais consistentes |
| **Financeiro** | Cabeçalho maior que Relatórios, quatro cards com bordas verdes extras, alerta tingido e raio variado | Cabeçalho e KPIs no padrão de Relatórios, botão de plano como ação principal, aviso neutro, tabelas compactas com hover suave |

### Preservação de contratos de interface

A navegação, diálogos, botão global de refresh, ações de acesso, funções de senha/MFA/WhatsApp, convites de equipe, concessão/cancelamento/prorrogação de licenças, gerenciamento de planos, URLs de exportação CSV, acessibilidade por nome e textos utilizados nos E2E permanecem presentes. Em particular: `Ver contatos das empresas`, `Não há sincronização automática`, `CENTRAL DE PROTEÇÃO`, `Proprietários ativos`, `Gerenciar planos`, `Planos` e `Licenças e recuperação`.

## Skills de frontend consultadas (20)

O conteúdo foi consultado em skills públicas; as diretrizes aplicáveis foram selecionadas para manter o design existente, sem refazer a base:

1. `emilkowalski/skills:apple-design` — hierarquia, tipografia e profundidade com contenção
2. `emilkowalski/skills:emil-design-eng` — detalhes visuais, feedback e consistência
3. `emilkowalski/skills:pick-ui-library` — preferir primitivas existentes
4. `emilkowalski/skills:animation-performance` — evitar efeitos caros
5. `emilkowalski/skills:review-animations` — não animar ações frequentes sem motivo
6. `vercel-labs/agent-skills:react-best-practices` — evitar refatoração de estado desnecessária
7. `vercel-labs/agent-skills:composition-patterns` — hierarquia de composição
8. `vercel-labs/agent-skills:web-design-guidelines` — semântica da interface e revisão
9. `addyosmani/agent-skills:frontend-ui-engineering` — evitar aparência genérica de IA
10. `addyosmani/agent-skills:accessibility-engineering` — preservar teclado e leitores de tela
11. `jakubkrehel/skills:better-interface` — priorização visual
12. `jakubkrehel/skills:better-ui` — raios, superfícies e ícones
13. `jakubkrehel/skills:better-layout` — espaçamento e relação entre seções
14. `jakubkrehel/skills:better-typography` — escala tipográfica consistente
15. `jakubkrehel/skills:better-colors` — papéis de cores e contraste
16. `jakubkrehel/skills:better-accessibility` — foco e labels
17. `jakubkrehel/skills:better-writing` — clareza de rótulos e estados
18. `jakubkrehel/skills:better-motion` — transições mínimas
19. `jakubkrehel/skills:interface-review` — preservação dos estados existentes
20. `pbakaus/impeccable:impeccable` — polimento com restraint para dashboards operacionais

## Validação e limites

- Inspeção de fonte via GitHub: os quatro arquivos contêm componentes shadcn, títulos padronizados, ações e seções essenciais. Checados também os textos de testes E2E existentes em `tests/e2e/integrations.spec.ts`, `tests/e2e/security-center.spec.ts`, `tests/e2e/platform-team.spec.ts` e `tests/e2e/superadmin.spec.ts`. Textos removidos inicialmente foram restituídos.
- **Ainda não houve** renderização comparativa com screenshots, testes automatizados executados no SHA desta branch, CI CircleCI verde nem validação em dispositivos reais. Não chamar de homologado.
- A cota Vercel Sandbox tinha sido esgotada em auditoria anterior. Sem ambiente de execução nesta conversa, não substituir evidência de runtime por inspeção de código. Manter em PR para revisão antes de mesclar.
