# QA visual — verificação em duas etapas

- Referência: `/tmp/codex-clipboard-7795fa97-9e44-40b1-b01c-65362f3f11af.png` (1672 × 941).
- Resultado em desktop: `/tmp/planora-verificacao-compacta.jpg` (1672 × 941, densidade 1); comparação: `/tmp/planora-verificacao-comparacao.jpg`.
- Resultado em celular: `/tmp/planora-verificacao-celular.jpg` (390 × 844, densidade 1).
- Estado: desafio de login com campo de código vazio; dados de teste em prévia isolada.

O cartão ficou propositalmente menor do que a referência por solicitação posterior. A ilustração fornecida, a organização das áreas, a família tipográfica existente, as cores, os textos e os seis espaços foram conferidos na comparação. O foco recebeu contorno mais escuro para melhorar a visibilidade. Em celular, a arte fica acima do formulário.

Foram verificados digitação, colagem integral e parcial, seleção por teclado e mouse, correção de dígitos, erro e confirmação com serviço de teste. Os testes de integração de autenticação e MFA passaram separadamente contra PostgreSQL isolado. Dispositivo físico e preenchimento automático por SMS não foram exercitados.

final result: passed

# QA visual — painel Planora Food

- Referências: as oito imagens enviadas em `/tmp/codex-clipboard-04d937c9-70f1-4d42-a9d5-5106cff42a89.png`, `/tmp/codex-clipboard-fc85995e-113d-4347-8f1e-963ec0694eb1.png`, `/tmp/codex-clipboard-0e3a9535-8610-45b5-a76f-8a2d25209842.png`, `/tmp/codex-clipboard-4138ea61-fb3f-4cfc-b0b7-dae948d7eeac.png`, `/tmp/codex-clipboard-981a4f04-48cc-4a7a-9869-4bc3bf78de7c.png`, `/tmp/codex-clipboard-37a2b72b-5f38-4ca6-8430-60cbf17d0432.png`, `/tmp/codex-clipboard-9fed48e8-79d3-48e9-9b41-c0bcbbfa5310.png` e `/tmp/codex-clipboard-2c9091ed-d5b1-49f2-8cee-910a797ebbb4.png` (1536 × 1024 cada, incluindo moldura de notebook).
- Implementação: `/home/jonasxz/Documents/Codex/2026-11-01/dee/outputs/planora-food-dashboard.jpg`, `/tmp/planora-food-mesas-final2.jpg`, `/tmp/planora-food-pdv-final2.jpg`, `/tmp/planora-food-cozinha-final.jpg`, `/tmp/planora-food-relatorios-final.jpg` e `/home/jonasxz/Documents/Codex/2026-11-01/dee/outputs/planora-food-dashboard-mobile.jpg`.
- Captura desktop: viewport CSS 1426 × 848, densidade 1, arquivo capturado em 1416 × 842 pela área disponível do navegador. A referência foi recortada para a área interna do aplicativo (1426 × 848 a partir de 55,72) e normalizada para 1416 × 842; a moldura do computador não faz parte da aplicação. Comparações completas: `/tmp/planora-food-overview-comparison-final.jpg`, `/tmp/planora-food-mesas-comparison.jpg`, `/tmp/planora-food-pdv-comparison-final.jpg` e `/tmp/planora-food-cozinha-comparison.jpg`. Foram também inspecionados os detalhes da comanda, produtos e cartões de mesa nas mesmas capturas.
- Captura mobile: viewport CSS 390 × 844; teste adicional em 320 × 700. Os sete módulos da prévia foram verificados quanto à largura do documento.

## Achados e iterações

1. [P1, corrigido] A primeira cozinha mostrava apenas um cartão por coluna e não tinha filtros de estação. Foram adicionados dados de exemplo, filtros funcionais e gráfico de eficiência; evidência em `/tmp/planora-food-cozinha-final.jpg`.
2. [P2, corrigido] Em 320 px, indicadores, mesas e clientes alargavam a página. As colunas passaram a permitir redução, os indicadores foram reorganizados e clientes ganhou uma lista compacta. Após a correção, a largura rolável foi igual à largura útil em visão geral, mesas, pedidos, PDV, cozinha, clientes e relatórios.
3. [P2, corrigido] A primeira comparação das mesas tinha hierarquia e ritmo vertical diferentes da referência. Foram ajustados título, data e espaçamento dos cartões; a saudação e data são atuais em vez de fixas no exemplo da imagem.
4. [P2, corrigido] Os nomes de produtos e valores do relatório ficavam apertados. Miniaturas, espaçamento e texto foram ajustados para a largura dos cartões.
5. [P3, diferença conhecida] As fotografias de produto e fachada foram geradas para esta implementação e não são os arquivos originais da imagem. A fonte e os ícones usam o sistema existente e a biblioteca Phosphor; por isso não são cópias pixel a pixel. As superfícies sólidas respeitam a preferência anterior por ausência de vidro e desfoque.

## Superfícies e funcionamento

- Tipografia: hierarquia, pesos e quebras comparados; a fonte do sistema é usada como aproximação. Espaçamentos e grade seguem a composição da referência sem reproduzir a moldura física do notebook.
- Cores: fundos claros e verdes de ação, com estados verde, vermelho e lilás nas mesas; superfícies sólidas por preferência do usuário.
- Imagens: miniaturas otimizadas em WebP e conferidas no navegador; todas carregaram sem erro. Textos e ícones são renderizados pela interface.
- Conteúdo: dados explicitamente identificados como fictícios na prévia; valores das comandas usam aritmética em centavos. O Pix da referência não foi reproduzido como código utilizável, pois não há integração ou cobrança real.
- Foram exercitados navegação entre módulos, filtros, busca de clientes, escolha de estação, detalhes de mesa, atalho de busca, mudança de quantidade, desconto e observação da comanda, seleção de pagamento e fechamento por teclado. O modal mantém foco e não confirma pagamento. Menu e detalhes mobile fecham com `Escape`, mantêm foco e liberam a rolagem ao fechar. Console do navegador sem erros observados.
- O acesso autenticado foi verificado com serviço de teste isolado: a conta escolhe explicitamente Food, a lista vem dos contextos autorizados e a visão geral mantém a estrutura dos indicadores e gráficos, com valores indisponíveis no lugar de dados fictícios. A API atual não informa o ecossistema da empresa; a identificação automática, provisionamento, operações, integração de pagamentos e persistência do Food continuam pendentes.

A verificação visual refere-se à prévia, e não representa homologação do ERP ou de segurança em produção.

final result: passed
