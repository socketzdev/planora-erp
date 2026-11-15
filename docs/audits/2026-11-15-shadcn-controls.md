# Migração automatizada de controles JSX: shadcn/ui

Preset: `b2plLkEjY`. Gerados pelo CLI oficial, usando componentes locais no diretório `components/ui`.

Este relatório conta as **tags** transformadas, incluindo fechamento. Não representa cobertura total dos diálogos, estados, tabelas, gráficos ou painéis.

Fonte preservada: eventos, handlers, rotas, aria, classes de negócio e domínio.
Controles nativos especiais (checkbox/radio/file/hidden/range/color e type dinâmico) preservados para migração manual.

## Arquivos alterados

| Arquivo | Tags modificadas |
| --- | ---: |
| `AIHubSidebar.tsx` | 21 |
| `FoodAIPage.tsx` | 21 |
| `FoodAgentActionCard.tsx` | 4 |
| `FoodAgentWorkflows.tsx` | 10 |
| `FoodAutoPrintControl.tsx` | 8 |
| `FoodCardapioPage.tsx` | 29 |
| `FoodCashShiftsPanel.tsx` | 28 |
| `FoodClientesPage.tsx` | 21 |
| `FoodDashboard.tsx` | 38 |
| `FoodDashboardUI.tsx` | 3 |
| `FoodDeliveryLocalPrintPanel.tsx` | 10 |
| `FoodDeliveryPage.tsx` | 40 |
| `FoodEstoquePage.tsx` | 39 |
| `FoodKitchenPage.tsx` | 10 |
| `FoodLocalPrintPanel.tsx` | 13 |
| `FoodMesasPage.tsx` | 77 |
| `FoodOnboardingPanel.tsx` | 2 |
| `FoodOperationsPages.tsx` | 6 |
| `FoodOptionalMenuPanel.tsx` | 18 |
| `FoodOverviewPage.tsx` | 4 |
| `FoodPartialReceiptsPanel.tsx` | 24 |
| `FoodPeopleShared.tsx` | 4 |
| `FoodPosPage.tsx` | 18 |
| `FoodPrintDevicePanel.tsx` | 9 |
| `FoodPrintQueue.tsx` | 16 |
| `FoodRecipesPanel.tsx` | 19 |
| `FoodReservationsPage.tsx` | 63 |
| `FoodServiceActions.tsx` | 49 |
| `FoodSessionCustomerPanel.tsx` | 6 |
| `FoodSettingsPage.tsx` | 14 |
| `FoodStaffPage.tsx` | 17 |
| `FoodTableElements.tsx` | 15 |
| `FoodTicketPreview.tsx` | 8 |
| `OwnerLink.tsx` | 10 |
| `PasskeySettings.tsx` | 10 |
| `PhoneVerificationPage.tsx` | 14 |
| `PlatformAIHandoff.tsx` | 14 |
| `PlatformAIPage.tsx` | 13 |
| `PlatformCompanies.tsx` | 13 |
| `PlatformCompanyCreate.tsx` | 46 |
| `PlatformCompanyDetails.tsx` | 39 |
| `PlatformContracts.tsx` | 37 |
| `PlatformDashboard.tsx` | 13 |
| `PlatformOperations.tsx` | 19 |
| `PlatformOverview.tsx` | 8 |
| `PlatformPlans.tsx` | 39 |
| `PlatformSections.tsx` | 9 |
| `PlatformSessions.tsx` | 8 |
| `PlatformShell.tsx` | 22 |
| `PlatformTotpSetup.tsx` | 10 |
| `main.tsx` | 33 |

Total de tags modificadas: 1021

## Limitações e QA pendentes

- Verificar visualmente todas as rotas e tamanhos (320, 390, 768, 1024, 1440px).
- Converter dialog/sheet/popup somente com foco, escape, scroll-lock e testes de integração.
- Confirmar controles em touchscreen e teclado, tema dark, estados financeiros e impressora.
- Rodar lint, teste completo e integração DB da CI antes de merge.
