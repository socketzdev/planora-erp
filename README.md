# Planora

SaaS ERP em reconstrução, com frontend Vite + React + TypeScript + shadcn/ui e backend Node.js + SQLite. O projeto continua se chamando **Planora**.

## Estado atual

- Autenticação real com e-mail/senha, sessão HttpOnly, proteção de origem e MFA opcional.
- **Superadmin: Visão geral** com design autoral de console administrativo minimalista em branco, cinza suave e acentos verde-mate.
- KPIs verdadeiros de empresas cadastradas, ativas e novas no mês.
- Primeiro acesso: tela dedicada ao cadastro inicial, sem quatro indicadores zerados nem gráfico ou tabela vazios.
- Depois do primeiro cadastro: quatro indicadores agrupados, gráfico real com Recharts e tabela pesquisável.
- Modal para cadastrar empresas usando a API real, sem seleção ou exibição de produtos no Superadmin.
- Sidebar oficial do shadcn/ui com SidebarProvider, SidebarInset, SidebarTrigger, SidebarRail, SidebarMenuItem e colapso para ícones, incluindo navegação móvel pelo Sheet.
- Layout full-screen com uma única rolagem principal e Sidebar oficial recolhível. A visão analítica só aparece após cadastrar alguma empresa.

**Ainda não incluído:** ERP operacional Food, provisionamento automático de tenants, vendas, planos, assinaturas, cobrança e faturamento. Nenhuma receita financeira fictícia é exibida no dashboard.

## Iniciar no Fedora / Linux

Requer Node.js **22.16+** (recomendado Node.js 24 LTS), npm e navegador.

~~~bash
npm install
npm run auth:setup
npm run auth:create -- seu@email.com
npm run auth:grant-superadmin -- seu@email.com
~~~

O comando de criação solicita uma senha de pelo menos 12 caracteres sem exibi-la no terminal. A promoção deve ser executada somente por um operador autorizado com acesso local ao servidor. **Nenhuma conta recebe automaticamente privilégios administrativos**. Conceder ou revogar privilégios invalida as sessões da conta.

Em terminais separados:

~~~bash
npm run dev:api
npm run dev
~~~

Abra http://localhost:5173 e entre com a conta promovida. O dashboard aparecerá após o login.

Se o arquivo .env já existir, auth:setup não o sobrescreve. Para revogar acesso administrativo:

~~~bash
npm run auth:revoke-superadmin -- seu@email.com
~~~

## Verificação

~~~bash
npm test
npm run build
~~~

Os testes incluem autorização da API administrativa, criação de empresa, validação de entrada, persistência, autenticação, sessão e MFA. O workflow de GitHub Actions também executa testes de API e build.

## Organização

- src/components/login-form.tsx: login shadcn.
- src/components/superadmin/dashboard.tsx: carregamento da visão geral e estado de navegação.
- src/components/superadmin/dashboard-shell.tsx: shell usando a Sidebar oficial com navegação em desktop/mobile.
- src/components/superadmin/overview-experience.tsx: primeiro acesso e visão analítica após cadastrar empresas.
- src/components/superadmin/recent-companies.tsx: tabela de empresas com filtros.
- src/components/ui/chart.tsx: contêiner e tooltip para Recharts, no padrão composicional shadcn.
- src/components/superadmin/create-company-dialog.tsx: formulário de cadastro.
- src/components/ui/: componentes básicos shadcn/ui.
- src/lib/auth-client.ts: cliente HTTP tipado.
- server/admin.mjs: métricas e criação de empresas.
- server/: autenticação, sessão, banco e CLI.
- tests/: integração de API.
- docs/: arquitetura, contrato da API, operação, segurança e testes.

### Design

O dashboard usa shadcn/ui e fundo branco. Com zero empresas, apresenta um fluxo de primeiro acesso sem os quatro KPIs, gráficos ou tabelas vazias. Após criar a primeira empresa, a visão analítica é exibida automaticamente. Os componentes Sidebar, Sheet, Tooltip e use-mobile foram adaptados do registry oficial shadcn/ui.

## Segurança e limites

- Sessões validadas no backend; somente usuários com role='superadmin' acessam /api/admin/*.
- Criação de empresas exige sessão Superadmin, método POST, origem autorizada e dados validados.
- Cadastro de empresa **não equivale a provisionamento completo de tenant**. Isolamento entre empresas deve ser implementado antes dos endpoints operacionais.
- Banco local SQLite, sem dados falsos nem gateway. Necessários infraestrutura, backups, monitoramento, testes de carga e revisão antes de produção com dados reais.
- Segredos, tokens de sessão e senha não são armazenados no localStorage.

Leia AGENTS.md e docs/API.md antes de ampliar o sistema.

## Verificação do visual

A nova composição é identificada por `data-planora-design="purposeful-overview-2026"` na visão geral. Após atualizar a branch e executar `npm install`, valide com `npm run build`, `npm test` e `npm run dev`. Se o npm ou o runner do GitHub Actions estiver indisponível, o build deve ser considerado **não verificado** até rodar localmente. A nova dependência frontend para gráficos é `recharts` v3.

### Versão compacta com Sidebar oficial

A implementação usa `SidebarProvider > Sidebar (collapsible=icon) + SidebarInset` e `SidebarTrigger`, seguindo a documentação oficial [shadcn Sidebar](https://ui.shadcn.com/docs/components/radix/sidebar). O arquivo `src/components/ui/sidebar.tsx` é baseado no código da registry oficial shadcn, e usa `src/components/ui/tooltip.tsx`, `src/components/ui/sheet.tsx` e `src/hooks/use-mobile.ts`. Também foram adicionados os tokens `--sidebar-*` ao `src/index.css`.

Em `localhost`, a versão se identifica por `data-planora-design="purposeful-overview-2026"`. O gráfico diminuiu de altura e a tabela mantém estado vazio compacto. Instale dependências e confira `npm run build` e `npm test` antes de produção.


## Primeiro acesso e estado com dados

A Visão geral apresenta a ação Criar primeira empresa quando o banco ainda está vazio. O registro inicial não provisiona automaticamente módulos operacionais: etapas futuras permanecem em desenvolvimento. Com uma ou mais empresas, os indicadores, gráfico e tabela usam dados reais da API. Após atualizar a branch, validar npm run build, npm test e o fluxo de criação no navegador.
