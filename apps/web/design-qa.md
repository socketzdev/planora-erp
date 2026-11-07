# Verificação visual — interface Apple Design

Em 03/11/2026 a interface web foi redesenhada na direção Apple Design (ver `docs/design/design-system.md`). Esta verificação registra o que foi observado.

## Método

- Build e lint web aprovados; testes unitários web aprovados (11/11).
- Prévia isolada com dados exclusivamente sintéticos: API simulada local em `127.0.0.1:3999` e servidor Vite em `127.0.0.1:4178`. Nenhuma credencial real foi usada; o ambiente de prévia foi encerrado ao final.
- Navegador integrado com captura de página inteira, em largura de janela de 800 px (única disponível na sessão). A verificação em 360/768/1280/1600 px e em dispositivo real continua pendente.

## Telas observadas

- Login, convite e MFA: cartão branco, tipografia do sistema, botão primário azul, campos com anel de foco azul, nota de segurança em cinza claro.
- Console: dashboard com indicadores, catálogo de ecossistemas, diretório de empresas (tabela vira cartões em telas estreitas), detalhes com preparação do ambiente, formulário de cadastro em etapas, segurança com papéis, busca ⌘K com material translúcido e scrim.
- Tema escuro do console: fundo preto, cartões `#1c1c1e`, acento azul de sistema, material translúcido visível com conteúdo rolando sob a topbar.
- Estados de carregamento e vazio observados (lista carregando, painel "aguardando dados", aviso de convite sem token).

## Ajustes feitos durante a prévia

- O diretório de empresas empilhava mal o cabeçalho e espremia a tabela entre 700 e 1100 px; o empilhamento passou para ≤1100 px e a tabela vira cartões em ≤900 px.
- A opacidade do material do diálogo de busca foi elevada (0,85 → 0,90) para leitura confortável.

## Segunda rodada — mais Apple (03/11/2026)

A pedido do usuário, os botões passaram a cápsula (`999px`), os cartões ganharam raios maiores (18 px), ícones de ação ficaram circulares e a tipografia recebeu a **Inter Variable** embutida (`InterVariable.woff2`, licença OFL) como aproximação da SF Pro fora do macOS, com `preload` no HTML e eixo óptico ativo. Barras de rolagem discretas acompanham o tema.

Verificação: `document.fonts` confirmou `Inter Variable` carregada (`status: loaded`; a fonte só é baixada pelo navegador quando usada na renderização). Telas de login, dashboard e diretório capturadas novamente: botões em pílula, campo de busca em cápsula e fonte nova visíveis. `pnpm build`, `pnpm lint`, `pnpm typecheck` e `pnpm test` passaram (27 API + 11 web).

## Terceira rodada — verde do Superadmin e popover de conta (03/11/2026)

A pedido do usuário, o acento do console passou de azul para verde claro (`#34c759` no claro, `#30d158` no escuro), com preenchimentos em texto verde-escuro para contraste AA; o gate de MFA recebeu o mesmo verde por escopo. Foi adicionado um avatar na topbar, à direita do botão de tema, com popover de conta (material translúcido, cabeçalho "Conta da plataforma / Sessão verificada" e item "Sair da conta" em vermelho).

Verificação em navegador (janela visível): popover abre ao clique com foco no item, fecha com `Escape` devolvendo o foco ao gatilho, fecha com clique fora; tema claro e escuro capturados; diretório com botões e marcas em verde; tokens do gate MFA conferidos (`--accent: #34c759`, `--accent-contrast: #062b10`). `pnpm build`, `pnpm lint`, `pnpm typecheck` e `pnpm test` passaram (27 API + 11 web).

## Quarta rodada — login conforme a referência do usuário (03/11/2026)

A tela de login foi refeita conforme a imagem de referência: painel esquerdo com a arte fornecida pelo usuário (`Ilustração Glassmorphism do Planora.png`, otimizada de 1,56 MB para 45 KB em WebP), painel direito com "Acesse sua conta", campos com placeholder e ícones, "Lembrar de mim" + "Esqueceu sua senha?", botão verde escuro "Entrar" e "Acessar com Google" com a marca oficial colorida no lugar de "Acessar outra empresa". O acento do login passou a verde escuro, escopado em `.login-page`.

Após revisão do usuário, a arte passou a ser exibida **sem qualquer corte**: o painel usa um fundo com as cores das bordas da própria imagem e a composição inteira centralizada, em qualquer largura. Verificação em navegador por iframes em 1440 px e 1200 px (a janela da sessão tem ~800 px, onde o painel esquerdo é ocultado) e formulário conferido na largura da janela. A logo do Google é o SVG oficial (4 cores).

## Quinta rodada — recuperação de acesso sem cortes (03/11/2026)

A tela `/esqueci-minha-senha` foi refeita na mesma composição, com a arte `Ilustração 3D de Segurança em Vidro Verde.png` (37 KB em WebP): marca em tile escuro + "Voltar", ícone de chave, "Vamos encontrar seu caminho de volta.", campo "E-mail de trabalho", botão "Enviar link de recuperação" e a nota de segurança com ícone de escudo. Um defeito encontrado na própria revisão (palavras coladas quando o `<br>` era ocultado em telas estreitas) foi corrigido com o espaço explícito no texto.

Verificação: capturas em 1440 px (arte inteira, sem corte) e na largura da janela (formulário completo); `pnpm build`, `pnpm lint`, `pnpm typecheck` e `pnpm test` passaram (27 API + 11 web). O usuário optou por manter o link "Fale com um especialista" apontando para `/convite` até definir o número do WhatsApp.

## Sexta rodada — correções reportadas pelo usuário (03/11/2026)

O usuário reportou a arte "no fundo, estranha" e rolagem na página de login. Causas e correções:
- **Rolagem**: o card (720 px mín. + padding) excedia a janela dele (1505×767). O card agora se ajusta à altura da janela (`min-height: min(calc(100dvh - 48px), 800px)`) com padding vertical de 24 px. Conferido por medição no navegador: `scrollable: false` em 1505×767 no login e, após compactar os espaçamentos do painel de recuperação (cabeçalho, ícone, título, formulário e nota), também na recuperação.
- **Imagem estranha**: as faixas do painel usavam um degradê chapado que não casava com as bordas da arte. O fundo voltou a ser um eco desfocado da própria imagem (blur 56 px, opacidade 0,65), que funde as bordas ao painel.

## Sétima rodada — imagem preenchendo o painel (03/11/2026)

O usuário reportou "um espaçamento aberto" na arte. As artes foram **estendidas com o próprio fundo** (extreminada direita e inferior, total 2304×2100): a composição original permanece inteira no canto superior e o degradê/onda da imagem continua até as bordas. O CSS do painel passou a `object-fit: cover` com `object-position: left top` — a imagem preenche 100% do painel em qualquer largura, sem cortar conteúdo e sem faixas. Medição no navegador em 1505×767: imagem renderizada em 691×697 (painel inteiro) e `scrollable: false` no login e na recuperação. `pnpm build`, `pnpm lint` e demais verificações passaram. Capturas pendentes por janela oculta da sessão.

`pnpm build`, `pnpm lint`, `pnpm typecheck` e `pnpm test` passaram (27 API + 11 web). As capturas finais ficaram pendentes porque a janela do navegador foi ocultada durante a sessão; a verificação de rolagem foi feita por medição no DOM.

## Limitações

- Não houve comparação pixel a pixel nem homologação com dados reais; a API real exige MFA e não foi usada na prévia.
- Layout de desktop largo (acima de ~800 px), celular real e zoom de 200% não foram exercitados nesta sessão.
- Estados de erro do backend (503, sessão expirada) foram exercitados apenas nos estilos, não com a API real.

## Resultado

`aprovado com ressalvas` — direção consistente nas telas observadas; validação de larguras maiores e dispositivos reais ainda pendente.
