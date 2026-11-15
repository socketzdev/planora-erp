# Visão geral: primeiro acesso e dashboard analítico

## Motivo
Uma plataforma com zero empresas não deveria mostrar quatro zeros, gráfico vazio e tabela vazia em destaque.

## Estados da interface
- Sem empresas: FirstRunOverview apresenta cadastro inicial, status Planora Food e três etapas honestas sobre o produto.
- Com empresas: PopulatedOverview mostra indicadores agrupados, evolução real e empresas recentes.
- Carregando: Skeleton em vez de números falsos.
- Erro: mensagem e botão para tentar novamente.

## Arquivos
- dashboard.tsx: busca a API e escolhe o estado adequado.
- overview-experience.tsx: telas inicial e analítica com componentes shadcn.
- recent-companies.tsx: tabela shadcn com filtros e pesquisa.
- dashboard-shell.tsx: SidebarProvider, SidebarInset e SidebarTrigger oficiais.
- create-company-dialog.tsx: formulário e POST da API existente.

## Limites
Criar empresa registra um negócio no banco SQLite. Não equivale a provisionar o Planora Food operacional; as etapas futuras são identificadas como em desenvolvimento.

## Testes
npm install, npm run build, npm test. No navegador, verificar estado sem empresas, cadastro, transição para dados, busca, filtro e responsividade.
O GitHub Actions falhou antes de executar jobs em PRs anteriores. Não alegar build validado sem execução.
