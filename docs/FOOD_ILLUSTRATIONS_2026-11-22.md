# Planora Food: imagens e ilustrações editoriais

Data: 2026-11-22.

## Implementação
- 12 ilustrações vetoriais originais dentro de `public/illustrations/food/*.svg`, carregadas por `src/components/food/food-artwork.tsx`.
- Componente `FoodPageHero` reutilizado em **todas as dez páginas** do dono/administrador e nos apps independentes de garçom, entregador e caixa.
- Componente `FoodEmptyArtwork` em estados sem registros, sem criar métricas falsas e sem fazer imagens de pratos passarem por fotos reais dos produtos do cliente.
- Fotografia editorial onde faz sentido: visão geral (cozinha), pedidos (pizzas), mesas (salão), catálogo (pizza) e delivery (estabelecimento).
- Fotos externas usam `loading="lazy"`, largura otimizada e fallback local em erro. Todos os SVGs funcionam offline, inclusive no app mobile do garçom.
- Mobile mantém as ações em primeiro plano, artes com descrição e composição compacta; navegação e permissões não foram alteradas.

## Fotos pesquisadas e autoria

Fotos livres sob os termos da licença da Unsplash: https://unsplash.com/license

- Daniel: cozinha/pizzas https://unsplash.com/photos/a-person-making-pizzas-T_PbUhfwd0U
- Daniel: pizzas https://unsplash.com/photos/pizzas-on-plates-on-a-table-JcTGyFY6lWk
- Gerrie van der Walt: salão https://unsplash.com/photos/restaurant-interior-design-yM4GL3REtsU
- Eriel Ezequiel Reyes Saviñon: pizza artesanal https://unsplash.com/photos/a-pizza-sitting-on-top-of-a-pizza-pan-on-top-of-a-table-sqsaeZDOrLc
- Prakriti Khajuria: pizzaria https://unsplash.com/photos/a-restaurant-with-tables-and-chairs-in-front-of-it-IZZ0KwgKsCI

As fotos são **ilustrativas e não representam o restaurante do usuário nem seus produtos reais**. Não converter imagens genéricas em registros de catálogo. Se houver suporte futuro a uploads, fotografias próprias e específicas de cada produto devem ter prioridade.

## Padrão de design permanente

- shadcn/ui, cores semânticas e acento verde suave.
- Imagem apoia compreensão; não substitui números, rótulos, formulário ou botão.
- Não sobrepor imagem aos botões em telas pequenas. Testar 320/375/390/430/768/1024/1440 px.
- Não usar URLs aleatórias, arquivos de terceiros sem origem, imagens comerciais sem licença adequada ou fotos que falsifiquem situações de operação.
- Preferir SVG local para estado vazio, para não depender de conexão e manter a velocidade.
- Referências: https://ui.shadcn.com/docs/components/radix/empty e https://developer.apple.com/design/human-interface-guidelines/tab-bars/
