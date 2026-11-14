# Planora — Apple Design × identidade verde (web)

Direção visual consolidada a partir das referências escolhidas:

- **Dashboard SaaS Planora em Verde Minimalista.png** (console desktop);
- **Mockup completo do app Planora.png** (navegação e fluxos compactos).

## Paleta

| Token visual | Valor | Aplicação |
| --- | --- | --- |
| Verde principal | `#77BF65` | Ícones ativos, contornos de CTA e feedback |
| Verde claro | `#A7DF91` | Apoio e profundidade pontual |
| Verde suave | `#E9F8E4` | Seleção de navegação e superfícies destacadas |
| Texto principal | `#182019` | Contraste de leitura |
| Texto secundário | `#6B756D` | Rótulos e descrições |
| Separadores | `#E8EEE5` | Bordas leves |
| Fundo | `#FFFFFF` | Branco puro da referência |
| Cards | `#FFFFFF` | Painéis de dados opacos |

Ações primárias usam **branco + borda verde + texto verde**, em vez de gradientes brilhantes. Estado de mesa livre usa verde suave, ocupada vermelho suave e aguardando conta âmbar suave; não transformar tudo em verde quando a cor carrega significado.

## Layout responsivo

- **Autenticação / recuperação / verificação:** cards arredondados, campos claros, foco verde, arte preservada no lado esquerdo quando houver espaço.
- **Superadmin:** sidebar com identidade e navegação por grupo; busca em formato de cápsula, cards de indicadores e tabelas com espaçamento amplo. Permissões e links vêm dos dados reais; não criar métricas estáticas.
- **Planora Food desktop:** sidebar e topbar com translucidez leve; conteúdo sólido, gráficos e KPIs reais. A primeira métrica do dashboard usa acento verde em texto ou ícone, **não fundo verde**.
- **Planora Food mobile:** barra inferior funcional **Início, Mesas, Pedidos, PDV, Mais**; o último botão abre a sidebar com todas as seções. Respeitar `env(safe-area-inset-bottom)`.
- **Mesas:** grade com estado semântico e modal de atendimento; preservar botões e estados de negócio existentes.
- **PDV, estoque, clientes, relatórios, cozinha, cardápio e configuração:** controles e cards padronizados pelos mesmos tokens.

## Implementação

- `apps/web/src/styles/apple-foundation.css`: base visual das telas de acesso;
- `apps/web/src/styles/platform/apple-platform.css`: console Superadmin;
- `apps/web/src/styles/food/apple-food.css`: Food desktop/mobile, incluindo barra inferior;
- `apps/web/src/FoodDashboard.tsx`: navegação inferior com destinos reais;
- `apps/web/src/PlatformShell.tsx`: cartão de contexto do console.

Os arquivos novos são importados **após** os estilos das funcionalidades para sobrescrever a apresentação sem reescrever handlers, endpoints, autenticação, autorização ou filtros. Componente novo deve, sempre que possível, reutilizar tokens e classes existentes.

## Regras de qualidade

1. Não inventar dados, percentuais, clientes, pagamentos ou assinaturas para preencher espaços vazios.
2. Manter leitura de texto em painel opaco. Usar `backdrop-filter` apenas na navegação e barra de ferramentas, com blur moderado.
3. Controles navegáveis por teclado, foco visível e alvos de toque suficientes; modal e drawer preservam o gerenciamento de foco.
4. Respeitar `prefers-reduced-motion`.
5. Não alterar a semântica de botões: ações inexistentes devem continuar claramente indisponíveis.
6. Preservar o tema escuro explícito do Superadmin para quem o escolher.
7. Todos os dados vêm das APIs existentes; alterações de CSS e layout não conferem prontidão de produção ao ERP.

## Validação

CI: `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`.

Além do CI, realizar revisão visual de 320, 375, 430, 768, 1024 e 1440 px antes da implantação: overflow de filtros, legibilidade, cores de status, toque no rodapé, bottom sheet e formas com teclado virtual. O CI não substitui essa conferência visual.
