# Planora

SaaS ERP em reconstrução, com frontend Vite + React + TypeScript + shadcn/ui e backend Node.js + SQLite. O projeto continua se chamando **Planora**.

## Estado atual

- Autenticação real com e-mail/senha, sessão HttpOnly, proteção de origem e MFA opcional.
- **Superadmin: Visão geral** com design autoral de console administrativo minimalista em branco, cinza suave e acentos verde-mate.
- KPIs verdadeiros de empresas cadastradas, ativas e novas no mês.
- Painel em bento grid com KPIs reais (empresas cadastradas, ativas e novas no mês), gráfico shadcn Chart + Recharts v3 com período de 6/12 meses, painel Food com Progress e tabela com filtros Select.
- Modal para cadastrar empresas da plataforma **Planora Food** usando a API real.
- Interface com componentes shadcn/ui locais: Card, Button, Input, Badge, Avatar, Dropdown Menu, Sheet, Progress, Skeleton, Table, Tabs, Select, Dialog e Chart; Lucide para ícones.
- Layout full-screen com um único scroll na área principal, sidebar desktop independente e menu Sheet no mobile. Gráfico sem dados exibe estado vazio explícito.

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
- src/components/superadmin/dashboard-shell.tsx: layout responsivo, menu e perfil.
- src/components/superadmin/overview-panels.tsx: painel bento, gráfico Recharts, plataforma e tabela.
- src/components/ui/chart.tsx: contêiner e tooltip para Recharts, no padrão composicional shadcn.
- src/components/superadmin/create-company-dialog.tsx: formulário de cadastro.
- src/components/ui/: componentes básicos shadcn/ui.
- src/lib/auth-client.ts: cliente HTTP tipado.
- server/admin.mjs: métricas e criação de empresas.
- server/: autenticação, sessão, banco e CLI.
- tests/: integração de API.
- docs/: arquitetura, contrato da API, operação, segurança e testes.

### Design

O dashboard foi reconstruído com layout editorial minimalista próprio, usando Tailwind CSS e componentes shadcn/Radix, sem CSS legado da página. Mantém fundo branco puro, verde apenas nos detalhes, tipografia de alto contraste e hierarquia clara. A janela é inteiramente ocupada pelo aplicativo; a rolagem vertical fica apenas na área principal. Os estados de carregamento usam Skeleton e não exibem métricas fictícias. O preset solicitado continua sendo **b2pjIZwOW** (configurado em components.json). Para reaplicá-lo localmente: npm run setup:preset.

## Segurança e limites

- Sessões validadas no backend; somente usuários com role='superadmin' acessam /api/admin/*.
- Criação de empresas exige sessão Superadmin, método POST, origem autorizada e dados validados.
- Cadastro de empresa **não equivale a provisionamento completo de tenant**. Isolamento entre empresas deve ser implementado antes dos endpoints operacionais.
- Banco local SQLite, sem dados falsos nem gateway. Necessários infraestrutura, backups, monitoramento, testes de carga e revisão antes de produção com dados reais.
- Segredos, tokens de sessão e senha não são armazenados no localStorage.

Leia AGENTS.md e docs/API.md antes de ampliar o sistema.

## Verificação do visual

A nova composição é identificada por `data-planora-design="console-nov2026"` na visão geral. Após atualizar a branch e executar `npm install`, valide com `npm run build`, `npm test` e `npm run dev`. Se o npm ou o runner do GitHub Actions estiver indisponível, o build deve ser considerado **não verificado** até rodar localmente. A nova dependência frontend para gráficos é `recharts` v3.
