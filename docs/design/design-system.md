# Design system — direção visual

## Direção ativa: Apple Design (03/11/2026)

A pedido do usuário, a interface passou a seguir a linguagem do Apple Design — tipografia do sistema, materiais translúcidos restritos ao chrome, movimento curto e interrompível, superfícies de conteúdo sólidas. Esta direção substitui a instrução anterior de "superfícies sólidas, sem efeito de vidro" (02/11), que fica registrada como histórico em `docs/progress/2026-11-02-auditoria-nucleo-saas.md`.

Os valores da especificação mestre (`PLANORA_MASTER_SPEC.md`, seção C10) continuam a base: fundo claro, cartões brancos, separadores discretos e um único acento primário. O acento passou a ser o azul de sistema (o tom verde anterior era derivação local), coerente com os tokens `accent #2457E6` previstos na especificação.

### Tokens

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--ink` | `#1d1d1f` | `#f5f5f7` | Texto principal |
| `--ink-secondary` | `#6e6e73` | `#a1a1a6` | Rótulos e texto de apoio |
| `--ink-tertiary` | `#86868b` | `#8e8e93` | Metadados, placeholders |
| `--canvas` | `#f5f5f7` | `#000000` | Fundo da página |
| `--surface` | `#ffffff` | `#1c1c1e` | Cartões e painéis |
| `--line` / `--line-strong` | `rgba(0,0,0,.10)` / `#d2d2d7` | `rgba(255,255,255,.14)` / `#48484a` | Separadores e bordas de campo |
| `--accent` | `#0071e3` | `#0a84ff` | Ação primária, seleção |
| `--accent-ink` | `#0066cc` | `#409cff` | Links e textos de ação |
| `--success` / `--danger` / `--warning` | `#167445` / `#b42318` / `#8a5700` | `#30d158` / `#ff453a` / `#ff9f0a` | Semântica de estado |

O console define os mesmos valores no prefixo `--p-*`, com `--p-material` (`rgba(255,255,255,.72)` / `rgba(28,28,30,.72)`) e `--p-material-strong` para superfícies maiores.

O console da plataforma (Superadmin) e o gate de MFA usam **verde claro** como acento (`#34c759` no claro, `#30d158` no escuro). Preenchimentos verdes usam texto verde-escuro (`--p-accent-contrast: #062b10`) para manter contraste AA; links e ícones usam `--p-accent-ink`. A topbar tem um avatar com popover de conta (material, item "Sair da conta" em vermelho, no padrão de listas da Apple).

O **login e a recuperação de acesso** seguem as composições de referência fornecidas pelo usuário (03/11/2026): painel esquerdo com a arte glassmorphism do Planora e painel direito com o formulário, acento verde escuro (`#1b5e33`) e, no login, a entrada por Google com a marca oficial colorida. As artes são **estendidas com o próprio fundo da imagem** (até 2304×2100): a composição original fica inteira no canto superior e o degradê/onda dela continua até as bordas — o painel fica integralmente preenchido, **sem corte de conteúdo e sem espaço vazio**, em qualquer largura. Abaixo de 1020 px o painel de arte é ocultado e resta o formulário. O card se ajusta à altura da janela (sem rolagem em desktops comuns) e os espaçamentos do painel de recuperação foram compactados. A recuperação mantém o link "Fale com um especialista" apontando para `/convite` por decisão do usuário, até haver o número do WhatsApp. Convite e redefinição de senha mantêm o azul de sistema.

### Tipografia

- Fonte do sistema (`-apple-system`, `SF Pro`) preferida; fora do macOS entra a **Inter Variable** embutida em `apps/web/public/fonts/InterVariable.woff2` (aproximação aberta da SF, pesos 100–900 com eixo óptico), pré-carregada em `index.html`. A fonte Albert anterior deixou de ser usada; seus arquivos permanecem no repositório sem referência.
- `font-optical-sizing: auto` ativo; títulos grandes com tracking `-0.028em`, corpo próximo de zero, rótulos maiúsculos com `+0.07em`.
- Entrelinha inversa ao tamanho: títulos `1.1`, corpo `1.5`.
- Números tabulares em métricas e tabelas.
- Espaçamentos em `rem`/`em` acompanham o tamanho de texto do usuário.

### Formas e raios

- Botões, chips, filtros e pílulas de estado usam cápsula (`999px`).
- Campos de formulário: 12–14px; cartões e painéis: 18px; diálogo de busca: 20px; autenticação: 28px.
- Botões de ícone são circulares; tiles de identidade usam quadrado arredondado de 12–18px.
- Barras de rolagem discretas (WebKit e Firefox) acompanham o tema claro/escuro.

### Materiais e profundidade

- Material translúcido apenas no chrome: sidebar, topbar e diálogo de busca (`backdrop-filter: blur(28–48px) saturate(180%)`). Conteúdo é sempre sólido.
- Superfícies maiores recebem blur mais forte; o diálogo de busca usa peso maior que a topbar.
- `@supports not (backdrop-filter)` e `prefers-reduced-transparency: reduce` recebem superfícies sólidas.
- Sombras discretas (`0 1px 2px` + profundidade ampla e leve) em vez de contornos pesados.

### Movimento

- Feedback no toque (`:active` com `scale(.97–.98)`, ~120 ms) em botões e itens de navegação.
- Transições de 160–260 ms com `cubic-bezier(0.25, 1, 0.5, 1)`; diálogo de busca entra com deslocamento curto e leve escala.
- `prefers-reduced-motion: reduce` zera durações de animação/transição globalmente, preservando mudanças de cor.
- Transição de tema claro/escuro suavizada para evitar salto de brilho.

### Acessibilidade

- Foco visível com anel azul de 3 px e offset de 2 px; campos desenham o próprio anel (`focus-within`).
- Alvos de toque com no mínimo 36–42 px de altura.
- `prefers-contrast: more` reforça separadores e textos secundários.
- Contraste conferido nas combinações usadas nas prévias; a meta segue WCAG 2.2 AA por jornada.

### Localização

- Moeda e datas em pt-BR; o vocabulário de interface segue `docs/product/glossary.md`.

## Próximos passos de design (pendentes)

- Validação visual em 360/768/1280/1600 px e em dispositivos reais (a prévia desta mudança rodou em ~800 px de largura).
- Componentes de dados complexos (tabelas densas, gráficos) quando existirem fontes reais.
- Modo escuro no painel do cliente quando o painel existir; hoje o escuro cobre apenas o console.
