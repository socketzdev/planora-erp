# Primeiro acesso e dashboard

O dashboard Efferd 3 adaptado à Planora mostra KPIs com zero e SVGs de estados vazios até o primeiro cadastro. Não gera números fictícios.

Com empresas, são exibidos indicadores, gráficos mensais/semanais e cinco cadastros recentes. O botão Ver todas as empresas abre uma tela própria com busca SQL, filtro, paginação e atualização de status.

Arquivos principais: src/components/superadmin/dashboard.tsx, companies-page.tsx, create-company-dialog.tsx, src/components/dashboard.tsx.

Criar empresa não configura um ERP operacional nem cria tenants isolados. Dados financeiros não são fabricados.
