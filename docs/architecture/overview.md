# Arquitetura atual do Planora

> Revisão documental de 11/11/2026, com base na branch `main` do repositório. Esta página descreve o código observado, não uma certificação de produção.

## Organização

- **Monorepo pnpm:** `apps/web` (React 19, Vite e TypeScript) e `apps/api` (NestJS sobre Express, TypeScript e Node.js).
- **PostgreSQL:** persistência relacional, migrações Drizzle/SQL, constraints, RLS forçada nas tabelas operacionais e funções transacionais em PL/pgSQL.
- **Autenticação:** Better Auth; cadastro por convite; login por senha e integração Google opcional; MFA TOTP para a administração da plataforma.
- **Separação de credenciais:** papéis `planora_runtime`, `planora_control`, `planora_worker` e `planora_migration` com objetivos distintos. Essa separação **não** elimina os riscos de comprometimento da identidade descritos em [Riscos](../progress/RISKS.md).
- **Tenancy:** tenants, empresas, unidades e escopos associados a identidades; `withContext` fornece contexto local à transação e consultas sujeitas às regras do banco.
- **Superadmin:** dashboard, cadastro/edição inicial de empresas, vínculo de responsável, papéis e sessões administrativas, além de fila parcial de provisionamento.
- **Food:** cardápio, mesas, sessões de atendimento, cozinha, transferências, taxa de serviço, recebimentos **registrados manualmente**, pedidos, indicadores, clientes e ajuste manual de estoque.

## Fluxo operacional resumido

```text
Navegador (React/Vite)
       |
       v
API NestJS/Express + Better Auth
       |
       v
PostgreSQL (RLS, funções SQL, transações)
```

O backend registra grande parte das rotas diretamente em `apps/api/src/main.ts`. Refatoração para controllers/módulos mais coesos é uma melhoria futura, não uma condição para afirmar que a API está inteiramente modularizada.

## Limites do estágio atual

O projeto **não está pronto para produção**. Ainda faltam homologação de cobrança/fiscal/impressão, PDV, delivery, baixa automática por venda, planos/assinaturas, operações comerciais completas, recuperação segura de MFA e teste de backup/restauração/rollback. O uso da RLS não isola a aplicação contra SQL arbitrário executado com a credencial de runtime.

Para o estado recente, consulte [STATE](../progress/STATE.md), [BACKLOG](../progress/BACKLOG.md), [Riscos](../progress/RISKS.md) e o [runbook](../runbooks/README.md). Decisões e propostas anteriores são preservadas em [ADRs](adr/) e nos [planos](../plans/), sem serem tratadas como funcionalidades já entregues.
