# Migração global shadcn/ui (15/11/2026)

## Origem e objetivo
Preset do usuário: \`b2plLkEjY\`, tokens OKLCH para light/dark e \`--radius: 0.875rem\`.
O Planora atual usa React 19 e Vite 8, com CSS legado por domínio e sem Tailwind/shadcn.
A migração ocorre em uma branch isolada e não modifica APIs, autenticação, banco ou pagamentos.

## Preparação reproduzível
1. \`pnpm install --frozen-lockfile\`
2. \`pnpm --filter @planora/web add -D tailwindcss @tailwindcss/vite tw-animate-css\`
3. \`pnpm dlx shadcn@latest apply --preset b2plLkEjY --yes --cwd apps/web\`
4. \`pnpm dlx shadcn@latest add button input textarea native-select label card badge --yes --cwd apps/web\`
5. \`node scripts/migrate-shadcn-controls.mjs\`
6. \`pnpm --filter @planora/web typecheck && pnpm --filter @planora/web test && pnpm --filter @planora/web build\`

A ação da branch executa os comandos e grava alterações e \`pnpm-lock.yaml\`.
Esse passo **não equivale à migração completa do aplicativo**: só os componentes JSX
compatíveis 1:1 são convertidos automaticamente. A troca de diálogos, popovers,
navegação, tabelas, gráficos e widgets operacionais exige revisão por fluxo.

## Escopo obrigatório de QA antes de integrar
Login/recuperação/MFA, Superadmin, criação de empresa, planos, contratos,
Food: Dashboard, Mesas, Garçom, PDV, impressão, Caixa, Entregas, Estoque, Reservas,
AI panel, dispositivos móveis, acessibilidade, foco de modais e contraste de tema.
As regras CSS legadas permanecem enquanto não houver regressão visual atestada
com capturas de navegador.

**Não afirmar que tudo foi convertido, nem pronto para produção, sem evidência.**
