# Planora

Nova base do **Planora**, criada com Vite, React, TypeScript e o preset oficial shadcn/ui **b2pjIZwOW**.

> **Estado:** fundação visual e protótipo navegável. Os dados da interface são demonstrativos. Ainda não existem autenticação, persistência, APIs, pagamentos ou agente Gemini nesta reconstrução.

## Executar localmente

Requer Node.js 22+.

```bash
npm install
npm run dev
```

Acesse a URL indicada pelo Vite, normalmente `http://localhost:5173`.

## Verificações

```bash
npm run build
npm run lint
```

## Estrutura

- `src/app/`: navegação, layout e composição da aplicação
- `src/features/`: módulos independentes de negócio
- `src/lib/`: tipos e dados de demonstração
- `src/components/ui/`: componentes gerados pela CLI do shadcn

## Princípios

Interface branca, consistente e responsiva. Utilize shadcn/ui antes de criar componentes próprios. Estado de servidor, autenticação, permissões e persistência devem ser implementados em uma camada própria antes de qualquer lançamento real. Nunca inserir segredos no frontend. Este repositório substitui a implementação antiga; o histórico de segurança anterior permanece em `backup/planora-legacy-2026-11-15`.
