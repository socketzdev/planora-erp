# Migração automatizada de controles JSX: shadcn/ui

Preset: `b2plLkEjY`. Gerados pelo CLI oficial, usando componentes locais no diretório `components/ui`.

Este relatório conta as **tags** transformadas, incluindo fechamento. Não representa cobertura total dos diálogos, estados, tabelas, gráficos ou painéis.

Fonte preservada: eventos, handlers, rotas, aria, classes de negócio e domínio.
Controles nativos especiais (checkbox/radio/file/hidden/range/color e type dinâmico) preservados para migração manual.

## Histórico acumulado

- Primeira execução: **51 arquivos TSX**, com **1.021 tags JSX** transformadas.
- Refinamento de cards e badges: **28 tags JSX adicionais**.
- **Total acumulado: 1.049 tags JSX** (abertura e fechamento contadas separadamente).
- Ambas as execuções do gerador oficial completaram typecheck, testes do frontend e build com sucesso.

Os números abaixo detalham somente o **refinamento**, não todo o conjunto migrado. A relação da primeira execução está no histórico do GitHub do documento.

## Arquivos alterados

| Arquivo | Tags modificadas |
| --- | ---: |
| `FoodCardapioPage.tsx` | 2 |
| `FoodDashboard.tsx` | 2 |
| `FoodEstoquePage.tsx` | 2 |
| `FoodKitchenPage.tsx` | 4 |
| `FoodMesasPage.tsx` | 4 |
| `FoodOptionalMenuPanel.tsx` | 2 |
| `FoodPeopleShared.tsx` | 2 |
| `FoodPosPage.tsx` | 2 |
| `FoodSettingsPage.tsx` | 2 |
| `FoodStaffPage.tsx` | 2 |
| `PlatformOverview.tsx` | 2 |
| `PlatformShell.tsx` | 2 |

Total de tags modificadas: 28

## Limitações e QA pendentes

- Verificar visualmente todas as rotas e tamanhos (320, 390, 768, 1024, 1440px).
- Converter dialog/sheet/popup somente com foco, escape, scroll-lock e testes de integração.
- Confirmar controles em touchscreen e teclado, tema dark, estados financeiros e impressora.
- Rodar lint, teste completo e integração DB da CI antes de merge.
