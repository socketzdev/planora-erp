## Atualização atual do modal Criar empresa (21/11/2026)

O wizard atual tem **4 etapas: Produto, Empresa, Plano, Revisão**, e não solicita responsável/convite no cadastro. Painel fotográfico e selector Food com branco/cinza neutro, apenas acentos verdes discretos. Formulário opcional de telefone nacional usa prefixo visual +55 e máscara de DDD, evitando descrições excessivas. Plano e revisão exibem informações essenciais em blocos clean. O texto abaixo sobre 5 etapas/DrawKit é histórico e foi substituído por esta especificação e pelas entradas recentes em `docs/FRONTEND.md`.

# Design system canônico do Planora Superadmin

> Especificação **do que existe hoje** e direção aprovada para melhorias. Para estrutura real dos componentes leia [FRONTEND.md](FRONTEND.md). Snapshot inicial: 2026-11-16, `fd9dff4`.

## Modal de criação de empresas, versão limpa (21/11/2026)

A etapa Produto mostra **Planora Food** como único produto efetivamente selecionável. Segmentos futuros são exibidos apenas ao expandir o grupo “Outros segmentos”, com rótulos `Em breve`, sem falsas prévias ou botões de cadastro. A coluna esquerda contém foto editorial de restaurante com legenda discreta de preparação do workspace técnico vazio. Em celulares, a mesma foto aparece num banner compacto. Evitar colagens de pequenos desenhos, 4 grandes cartões simultâneos e redundâncias entre card, badge e texto.

A imagem utiliza URL do CDN Unsplash licenciada para uso comercial (sem fonte de imagens local adicionada), com fallback visual quando indisponível. Fases de criação, autenticação, proteção de replay e planos reais continuam preservados. O modo operacional Planora Food ainda não está implementado.

## Direção inegociável

- Visual **Apple-inspired**: calmo, preciso, limpo, moderno, minimalista e com detalhes deliberados. Não copiar marca Apple ou interfaces proprietárias literalmente.
- **Fundo da aplicação branco puro** (`--background: oklch(1 0 0)`, equivalente a `#FFF`). O verde é acento, destaque ou **gradiente dentro de alguns cards**, nunca um banho de verde por toda a tela.
- Sidebar própria shadcn/Efferd 3, sutilmente distinta do conteúdo. Não aumentar/sidebar quando ajustar escala interna. Soluções visuais devem parecer integradas, não blocos genéricos acumulados.
- Composição do Superadmin remete a dashboards financeiros modernos **sem inventar dados financeiros**. Dashboard registra empresas e tendências de cadastro, não receita.
- Apenas Planora na navegação/visão geral do Superadmin. **Exceção específica autorizada em 20/11/2026:** o modal amplo **Criar empresa** apresenta "Planora Food" como produto técnico selecionável, e outros produtos futuros apenas como "Em breve" desabilitados. Fora desse seletor, não expor branding Food ou produtos sem implementação. Backend mantém `platform=food` como único tipo provisionável.

## Paleta e tokens reais

Tokens atuais estão em `src/index.css` num único `:root`; o CSS usa valores OKLCH semânticos de Tailwind/shadcn.

| Uso | Referência visual |
|---|---|
| Background e Card | `--background`, `--card` em branco |
| Texto | `--foreground`, `--muted-foreground` |
| Borda | `--border`, `--sidebar-border`, discretas |
| Sidebar | `--sidebar` leve, não verde saturado |
| Primary | `--primary` em verde da marca |
| Charts | `--chart-1:#168451`, `#49ad78`, `#7bcca1`, `#badfc8`, `#dcebe1` |
| Hero de saudação | gradiente local `#effaf2` → branco, borda `#e4eee6` |
| Botão de criação do hero | `#137d4f` com hover mais escuro |

As cores hex dos componentes são decisões de UI atuais, não substituem os tokens globais. Prefira token semântico quando aplicável. Não misturar dezenas de verdes aleatórios por tela.

## Tipografia, densidade e ritmo

- `--font-sans`: system UI com fontes nativas como prioridade. **Não** carregar SF Pro proprietária nem adicionar binários de fonte sem autorização/licença.
- Título/salutação do hero: 25–30 px; cabeçalho da página: aproximadamente 24 px. Corpo de controle ~13–14 px. Microtexto de 10–11 px já aparece no legado; **melhorar legibilidade**, evitar adicionar mais.
- Cards discretos com arredondamento consistente e sombra quase invisível. Espaçamento coeso, grid responsivo, texto com hierarquia clara.
- Evitar excesso de cards, bordas pesadas, dashboards fictícios, efeitos glass grandes, autoscroll, zoom global e ações duplicadas sem razão.

## Componentes e navegação

- Base shadcn/radix-nova, adaptada de Efferd Dashboard 3; controles em `src/components/ui/*`. Usar primitivas existentes: `Sidebar`, `Dialog`, `Table`, `Select`, `Button`, `Card`, `Tabs`, `Tooltip`, `Sheet`.
- Menu implementado em `app-sidebar.tsx` e `app-shared.tsx`: Visão geral, Empresas e Segurança reais; Financeiro/Relatórios/Configurações/Ajuda desabilitados.
- Sidebar colapsável e mobile Sheet, com ícones Lucide, submenus semânticos e rodapé com ilustração local dispensável por X.
- `Ctrl/Cmd+K` abre busca **de páginas do menu**, não busca de empresas; não capturar atalho em input/diálogo.
- Conteúdo principal inclui hero com saudação local, CTA "Criar empresa", quatro KPIs, gráficos, lista de cinco recentes e atividade administrativa.
- Diálogo deve confirmar criação real, lidar com erro/retry/idempotência e limpar campos ao fechar.
- Tela de empresas tem busca SQL paginada, filtros e status de configuração `Não configurado`.
- Segurança usa MFA TOTP **opcional** e QR gerado localmente, sem serviço público de imagens.

## Regras de estados reais

| Estado | Esperado |
|---|---|
| 0 empresas | KPIs zeros, ilustrações locais e texto esclarecedor, sem receita fake |
| Empresas cadastradas | Estatísticas/curvas reais do banco; nomes e contatos corretos |
| Busca sem retorno | Feedback "nenhum resultado", diferente de base vazia |
| Sessão revogada/role perdida | Desmontar painel protegido, pedir login/revalidar |
| API indisponível | Estado de erro e retry sem fingir logout automático |
| Salvar empresa lento/falhou | Botão bloqueado durante envio; chave de idempotência preservada até sucesso/cancelamento |
| Mobile | Sidebar em Sheet, tabela com scroll controlado, foco e sem overflow global |
| MFA ativo/inativo | Textos/ações coerentes; nunca registrar secret ou recovery codes |

## Acessibilidade e QA

- Labels e nomes acessíveis em inputs/botões, status de loading e erros por `role=status/alert`, foco visível.
- Revisar contraste WCAG (alvo AA), tamanhos mínimos de clique e texto legível. Microtipografia existente é dívida a reduzir.
- Testar pelo menos 390, 768 e 1440 px; tab/shift-tab, teclado, expandir/recolher sidebar, fluxo modal, dark mode do SO (UI permanece clara), estado sem empresas e com muitos cadastros.
- Rodar build/testes e QA visual; snapshots/fontes estáticos **não bastam** para declarar visual correto.

## Assets e licenças

- `public/illustrations/empty-growth.svg` e `empty-companies.svg`: ilustrações locais baseadas em Flowbite, licença em `LICENSE-flowbite.txt`.
- `public/illustrations/sidebar-highlight.webp`: cartão lateral local com X; verificar adequação visual e direitos de uso antes de substituir.
- `src/lib/qrcode.js`: QR TOTP local vendorizado, MIT em `src/lib/QR-CODE-LICENSE.txt`. QR não é decoração e não pode enviar segredo ao serviço externo.

## NÃO fazer

Não adicionar produto Food visível no Superadmin; não colocar fundo verde, dashboard genérico repetitivo ou cartão "Saúde do sistema"; não representar tabelas de restaurante/receita inexistentes; não ativar ações sem API; não reescrever todos os componentes shadcn por versões artesanais; não mexer em autenticação durante refatoração puramente visual sem testes correspondentes.

## Referência de densidade para páginas secundárias (20/11/2026)

**Referências visuais atuais:** Visão geral, Relatórios e Empresas. Nas páginas de Integrações, Segurança, Equipe e Financeiro: título principal 22 px, componentes shadcn em fundos brancos, `rounded-xl`, bordas `border-border/80` e tabelas/linhas para os dados operacionais. Use verde somente para estado disponível, ícones essenciais e ações primárias. Evite cartões independentes para cada indicador quando um `Card` dividido por separadores comunica melhor. Nenhuma regra de negócio ou autenticação deve ser alterada por retoques de apresentação.

Detalhes em `docs/SUPERADMIN_UI_POLISH_2026-11-20.md`. **Não inferir QA visual concluído pela presença destes estilos em código.**

## Padrão de wizard com ilustração (20/11/2026)

O modal **Criar empresa** usa layout desktop 46/54 (imagem ilustrativa externa de DrawKit grande à esquerda, wizard shadcn/Radix à direita), barra de progresso de 5 etapas, rodapé fixo e campos validados. A ilustração adapta-se ao produto, mas opções futuras só permitem prévia visual; cadastro e plano continuam restritos às capacidades efetivas da plataforma. Em mobile, a ilustração principal desaparece e surge uma versão compacta somente na primeira etapa. Não replicar este branding nas demais telas do Superadmin. Este wizard utiliza imagens **externas** do catálogo DrawKit, hospedadas em `cdn.prod.website-files.com`, conforme solicitação posterior do proprietário. Food usa a coleção específica Food & Restaurant Illustrations. A licença DrawKit autoriza uso comercial sem atribuição; manter a documentação de origem em `docs/COMPANY_CREATION_WORKFLOW.md`. A interface depende do CDN, não oferece imagens locais do wizard.

### Resiliência do wizard e revisão do design (20/11/2026)

O painel de imagem usa `ProductArtwork` para exibir mensagem acessível caso o CDN externo falhe; não bloquear operações por causa de decoração. Na etapa 2, os campos inválidos recebem foco; o rodapé mantém a ação primária no alcance do polegar. O modal `Criando sua empresa` não mostra X nem permite Escape enquanto a API executa; no estado de conclusão, apresenta a opção de fechar. O componente shadcn `DialogContent` aceita `showCloseButton` opcional (default true), sem modificar a experiência dos demais modais. Verificar licenciamento das thumbnails DrawKit antes do uso comercial, conforme guia do cadastro.
