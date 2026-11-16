# Planora

SaaS ERP em reconstrução com frontend Vite + React + TypeScript + shadcn/ui/Efferd 3 e backend Node.js + SQLite/WAL.

## Implementado

- Autenticação por e-mail/senha, sessão HttpOnly, MFA opcional, RBAC Superadmin e proteção de tentativas.
- Dashboard com indicadores reais e tendências mensais e semanais.
- Gerenciamento de empresas com página própria, busca e filtro via API, paginação, cadastro idempotente, status administrativo e trilha de auditoria com valores antes/depois.
- Configurações padrão por empresa e distinção entre cadastro administrativo e ambiente Food ainda não configurado.
- Segurança da conta em `/superadmin/security`: MFA opcional com QR gerado no navegador, códigos de recuperação e troca de senha.
- Rotas navegáveis `/superadmin`, `/superadmin/companies`, `/superadmin/security`, compatíveis com histórico do navegador.
- Interface clara, sidebar shadcn e ilustrações locais; sem cards de produto.
- Backup online SQLite criptografado, verificação e restore para arquivo separado.

**Não implementado:** isolamento multitenant, provisionamento operacional Food, PDV, estoque, mesas, comandas, colaboradores por empresa, receitas, cobranças ou agente de IA operacional. `status=active` apenas habilita o cadastro, não atesta operação.

## Iniciar no Fedora/Linux

Recomendado Node.js 24, suportado >=22.16 e <25.

~~~bash
npm ci
npm run auth:setup
npm run auth:create -- admin@exemplo.com
npm run auth:grant-superadmin -- admin@exemplo.com
~~~

Depois, em terminais separados:

~~~bash
npm run dev:api
npm run dev
~~~

Acesse http://localhost:5173. Nenhuma conta recebe Superadmin automaticamente.

## Validar

~~~bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run benchmark:admin
~~~

Testes unitários/HTTP usam SQLite em memória; Playwright usa uma API e banco temporários separados. GitHub Actions foi atualizado para usar npm ci e checks de build, auditoria e E2E. O CI ainda deve ser confirmado verde no SHA final; as execuções recentes falharam antes de expor logs de steps. Não considere aprovado sem evidência.

## Backup

~~~bash
npm run backup:setup
npm run backup:create
npm run backup:verify -- backups/ARQUIVO.encrypted
npm run backup:restore -- backups/ARQUIVO.encrypted /tmp/planora-restaurado.sqlite
~~~

A chave de backup é independente da MFA. Nunca restaure por cima do arquivo de banco em uso. Consulte docs/RUNBOOK.md e docs/DEPLOYMENT.md.

## Estrutura

- src/components/superadmin/: gestão e dashboard.
- src/components/ui/: componentes shadcn.
- server/: API, segurança, SQLite, backup.
- tests/: testes de API, segurança, backup e navegador.
- deploy/Caddyfile.example: referência de TLS/CSP e reverse proxy.
- docs/: contratos, segurança, operação e auditoria.

**Status:** beta local do Superadmin. A aprovação para produção depende de infraestrutura HTTPS real, restore offsite testado, monitoração, checagens CI efetivas e revisão de segurança externa.
