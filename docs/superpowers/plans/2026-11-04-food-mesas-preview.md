# Prévia de mesas — Planora Food

**Objetivo:** mostrar em uma captura como uma equipe de salão poderá acompanhar mesas e comandas.
**Direção:** ferramenta operacional clara e acolhedora; tema branco e verde já usado no Planora, sem efeito de vidro. Os estados das mesas e um painel de detalhes devem ser legíveis à primeira vista.
**Dados:** exemplos explícitos em memória, sem conexão com empresas ou pedidos reais; nenhuma operação financeira é simulada como concluída.
**Cores:** fundo `#f6f8f4`, superfície `#ffffff`, texto `#1e2c24`, ação `#245e3c`, verde suave `#e8f3e9`, atenção `#fff3dd`. Espaçamento baseado em 8 px.

1. [x] Criar prévia independente com filtros, busca, seleção e alteração de estado dos exemplos.
2. [x] Verificar a interface em desktop e celular, interações e ausência de rolagem horizontal.
3. [x] Registrar que a captura é demonstrativa e salvar a imagem solicitada.

Verificados na prévia isolada: busca, filtro por situação, mudança de estado, rejeição de número duplicado, criação de mesa de exemplo e fechamento do formulário por `Escape`. A captura desktop usa 1500 × 1000; a interface também foi inspecionada em 390 × 844. Não há backend de mesas ou persistência nesta entrega.

## Refinamento para celular

**Direção:** operação do salão com uma mão, inspirada na clareza das interfaces Apple e na identidade verde do Planora. Resumo compacto, filtros sem rolagem e detalhes em uma folha inferior facilitam consultas rápidas. Superfícies sólidas, tipografia do sistema, espaçamento de 4/8 px e bordas suaves mantêm o visual leve; não há vidro ou desfoque. Os dados continuam fictícios e identificados como prévia.

**Verificação:** inspecionados os tamanhos 320 × 700, 390 × 844 e 1440 × 900, sem rolagem horizontal. Na prévia em celular foram exercitados busca, filtros, abertura e fechamento de detalhes, transição de estado, fechamento ao sair do filtro e inclusão de mesa fictícia. Build, lint e 21 testes do frontend passaram. A demonstração continua sem backend ou persistência de mesas.
