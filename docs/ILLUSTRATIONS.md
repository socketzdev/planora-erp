# Assets locais, ilustrações e licenças

**Origem de verdade:** pasta `public/illustrations/` e `src/lib/`. Recursos são servidos localmente, não por imagens remotas. Nenhuma ilustração é evidência de dados ou funcionalidade real.

## SVGs do estado vazio

- `public/illustrations/empty-growth.svg`: arte adaptada do catálogo Flowbite Illustrations (Themesberg), exibida em estado vazio do crescimento.
- `public/illustrations/empty-companies.svg`: arte Flowbite adaptada, exibida em tabela sem empresas (não confundir com busca sem resultado).
- `public/illustrations/LICENSE-flowbite.txt`: licença mantida junto aos SVGs.

Origem de referência: https://github.com/themesberg/flowbite-illustrations. Foram adaptados à paleta Planora com uso decorativo (`alt=""`) e texto acessível próximo.

## Imagem ilustrativa da sidebar

- `public/illustrations/sidebar-highlight.webp`: imagem local no rodapé da Sidebar com texto "Tudo em um só lugar" e controle X.
- O estado de dispensa fica no navegador por usuário, em chave localStorage não sensível `planora.superadmin.sidebar-card.dismissed.<userId>`.
- A atribuição/procedência exata desta imagem **não está estabelecida neste documento**; antes de reutilizar em marketing, trocar asset ou redistribuir, confirmar origem, propriedade e licença. Não atribuir falsamente ao Flowbite sem prova.

## QR Code de MFA (não é imagem decorativa)

- `src/lib/qrcode.js` é o gerador QR vendorizado do projeto de Kazuhiko Arase, com tipagem `src/lib/qrcode.d.ts` e licença **MIT completa** em `src/lib/QR-CODE-LICENSE.txt`.
- A tela de Segurança renderiza QR **localmente no navegador** a partir de `otpauthUrl`; o segredo não vai para API de terceiros nem para `public/`.
- Não compartilhar screenshot contendo QR, URL ou segredo MFA em issues, logs, documentação ou suporte.

## Política de novos assets

Usar arquivos otimizados e locais com uso comprovado no layout. Incluir texto alternativo onde a imagem comunica conteúdo e `alt=""` quando puramente decorativa. Manter atribuição e licenças. Evitar imagens stock genéricas, recursos remotos para segredos ou SVG com script embutido.
