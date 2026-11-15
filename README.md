# Planora

SaaS ERP em reconstrução, com frontend Vite + React + TypeScript + shadcn/ui e backend Node.js + SQLite. O projeto continua se chamando **Planora**.

## Estado atual

- Autenticação real com e-mail/senha, sessão HttpOnly, proteção de origem e MFA opcional.
- **Superadmin: Visão geral** com visual inspirado na referência de dashboard financeiro, adaptado à gestão da Planora.
- KPIs verdadeiros de empresas cadastradas, ativas e novas no mês.
- Gráfico com dados reais, alternância shadcn Tabs entre 6 e 12 meses, painel Planora Food com progresso de empresas ativas e tabela shadcn com busca e Select de status.
- Modal para cadastrar empresas da plataforma **Planora Food** usando a API real.
- Interface reconstruída em módulos, usando Card, Button, Input, Badge, Avatar, Dropdown Menu, Sheet, Progress, Skeleton, Table, Tabs, Select e Dialog com primitivas Radix e tokens shadcn.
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
- src/components/superadmin/overview-panels.tsx: indicadores, gráfico, plataforma e tabela.
- src/components/superadmin/create-company-dialog.tsx: formulário de cadastro.
- src/components/ui/: componentes básicos shadcn/ui.
- src/lib/auth-client.ts: cliente HTTP tipado.
- server/admin.mjs: métricas e criação de empresas.
- server/: autenticação, sessão, banco e CLI.
- tests/: integração de API.
- docs/: arquitetura, contrato da API, operação, segurança e testes.

### Design

O dashboard foi refeito em Tailwind CSS e primitivas shadcn, sem o antigo arquivo dashboard.css de estilos globais da página. Mantém fundo branco, acentos verde-esmeralda, sombras suaves, bordas discretas e componentes acessíveis. A janela é inteiramente ocupada pelo aplicativo; a rolagem vertical fica apenas na área principal. Os estados de carregamento usam Skeleton e não exibem métricas fictícias. O preset solicitado continua sendo **b2pjIZwOW** (configurado em components.json). Para reaplicá-lo localmente: npm run setup:preset.

## Segurança e limites

- Sessões validadas no backend; somente usuários com role='superadmin' acessam /api/admin/*.
- Criação de empresas exige sessão Superadmin, método POST, origem autorizada e dados validados.
- Cadastro de empresa **não equivale a provisionamento completo de tenant**. Isolamento entre empresas deve ser implementado antes dos endpoints operacionais.
- Banco local SQLite, sem dados falsos nem gateway. Necessários infraestrutura, backups, monitoramento, testes de carga e revisão antes de produção com dados reais.
- Segredos, tokens de sessão e senha não são armazenados no localStorage.

Leia AGENTS.md e docs/API.md antes de ampliar o sistema.
