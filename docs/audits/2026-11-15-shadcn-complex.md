# Auditoria da migração shadcn/ui, Planora Web

Data: 2026-11-15. PR: #96. Branch: `design/shadcn-b2plLkEjY`.

## Situação de engenharia

**Migração das primitivas JSX: implementada no código-fonte, ainda não homologada.**
A `main` não foi modificada.

- Preset `b2plLkEjY`, design tokens OKLCH e cantos `0.875rem`.
- `Button`, `Input`, `Textarea`, `NativeSelect`, `Label`, `Card`, `Badge` e `Checkbox` substituíram controles legados.
- 19 primitivas complexas instaladas pelo CLI oficial: `Dialog`, `Sheet`, `AlertDialog`, `DropdownMenu`, `Popover`, `Tabs`, `Tooltip`, `Accordion`, `Collapsible`, `Command`, `Table`, `ScrollArea`, `Select`, `Separator`, `Checkbox`, `Switch`, `RadioGroup`, `Sidebar` e `Sonner`.
- As telas acessam os componentes em `src/components/ui/`; componentes compostos específicos do domínio (mesa, garçom, financeiro, tickets, IA) continuam sendo React, sobre as primitivas.
- Foram inspecionados 57 arquivos TSX de telas. Controles nativos remanescentes de `button`, `input`, `textarea`, `select`, `label`, `table`, `tr`, `td`, `th`, `details` e `summary` foram migrados. Marcação sem equivalente shadcn (`form`, `fieldset`, `option`, `svg`, `nav` etc.) permanece HTML, como deve ser.
- Novo teste automático `apps/web/test/shadcn-coverage.test.mjs` impede reintrodução inadvertida e exige imports explícitos dos componentes usados.

## Fluxos complexos implementados

| Área | Componente shadcn | Fluxos |
|---|---|---|
| Plataforma | Dialog | cadastro rápido e busca |
| Plataforma | Command | atalhos e busca das páginas autorizadas |
| Plataforma | AlertDialog | confirmação de reprocessamento |
| Plataforma | DropdownMenu | conta e sessão |
| Plataforma | Collapsible | grupos de navegação, opções de empresa e módulos de catálogo |
| Plataforma | Sheet | navegação mobile |
| Plataforma | Table | diretório de empresas |
| Food | Sheet | detalhes da mesa e menu mobile |
| Food / Agent | Tabs | abas de mesas, conversas, workflows, pagamento integral/parcelado |
| Food | RadioGroup | forma de pagamento e mesa de destino |
| Food | AlertDialog | recibos, divisão, reservas, rotação de QR e credenciais da impressora |
| Food | Dialog | prévias de comanda, fila de impressão e QR |
| Food | Collapsible | impressão local, histórico de caixa, distribuição de unidades |
| Food / autenticação | Checkbox | consentimentos, reconhecimento de risco, atualização automática e lembrar sessão |

Os componentes complexos mantêm foco/teclado do Radix, portais nos respectivos workspaces para preservar tema e estilos, além dos controles de fechamento em operações ocupadas. Os modos de impressão em papel e QR requerem verificação física: CSS e testes estáticos não substituem impressão.

## Evidências e limitações

- Execuções anteriores de CI até o commit `316f06c0d4` tiveram resultado positivo, antes dos ajustes subsequentes.
- As execuções recentes passaram a terminar com `failure` poucos segundos após a criação do job `verify`, com `steps: null` ou `steps: []`, antes de iniciar checkout, Node e testes. A causa exata não está disponível nos logs devolvidos pela API; verificar no painel de Actions se há um bloqueio de billing, quota ou runner.
- **Não existe evidência de CI verde no HEAD atual.** Não inferir conclusão do build, do TypeScript, dos testes de integração, de segurança ou da experiência visual a partir da inspeção estática.
- As alterações foram mantidas em PR draft. Não fazer merge sem homologar.

## Condições para considerar concluída

1. CI no commit do HEAD: lint, typecheck, testes unitários e integração Postgres, backup/restore, build e orçamento do bundle sem falhas.
2. QA real no navegador em pelo menos 320, 390, 768, 1024 e 1440 px: desktop e celular, claro/escuro, teclado, leitor de tela quando possível.
3. Login, recuperação de acesso, authenticator opcional e consentimentos.
4. Superadmin: criação rápida e completa, erros de validação, atualização de empresa, busca, navegação, sessões, permissões, planos e contratos.
5. Food: fluxo do garçom, abertura e transferência de mesa, divisão em parcelas/itens, pagamento, reservas e ações de IA.
6. Impressão real: 58/80mm, QR em A4, repetição de comanda, confirmação de recebimento, recuperação após falha e controle de duplicação.
7. Conferir zero travamentos, recargas automáticas indesejadas, perda de foco e problemas de sobreposição entre Dialog, Sheet e Menu.

**Parecer atual:** cobertura de primitivas implementada; homologação de produto pendente. O projeto ainda não deve ser chamado de 100% migrado e validado.
