# Planora

Nova base do **Planora**, ERP SaaS em reconstrução. A interface é minimalista, responsiva, com superfícies brancas e composição modular em React + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui.

> **Estado:** frontend demonstrativo local. Não está pronto para produção. Autenticação, banco de dados, isolamento por empresa, processamento de pagamento e impressoras **não** foram implementados nesta reconstrução.

## Começar

Requer Node.js 22.12+ e npm.

```bash
npm install
npm run dev
```

Abra o endereço mostrado pelo Vite, geralmente `http://localhost:5173`.

```bash
npm run build
npm test
```

**Importante:** o ambiente de execução desta reconstrução estava sem acesso ao registro do npm e o runner do GitHub Actions falhou antes de iniciar etapas. Assim, as dependências e os testes **não foram executados aqui**; a instalação no seu PC é necessária para confirmar a build. O `package-lock.json` será criado no primeiro `npm install` e deve ser versionado em seguida.

## Sobre o preset shadcn

Preset escolhido: **`b2pjIZwOW`**.

Este é o comando de inicialização exato para um projeto vazio:

```bash
npx shadcn@latest init --preset b2pjIZwOW --template vite
```

Os componentes de `src/components/ui` foram incorporados da fonte oficial do shadcn/ui, com imports locais compatíveis. A estrutura Vite foi configurada manualmente como alternativa porque a execução do CLI ficou bloqueada. **Não seria correto dizer que o preset personalizado já foi aplicado.**

Para aplicar as escolhas exatas de tema/fontes do preset **nesta base já existente**, faça no seu computador:

```bash
npx shadcn@latest apply b2pjIZwOW
npm run build
npm test
```

Faça um commit após verificar o resultado. A aplicação foi organizada de modo a manter a maior parte do estilo próprio em `src/styles/planora.css`, sem reescrever os componentes oficiais.

## Recursos da base

- Dashboard do Superadmin, com métricas demonstrativas.
- Empresas: listagem, busca e cadastro de demonstração validado.
- Planora Food: salão de mesas responsivo, adição e remoção de itens, encerramento de comandas.
- Histórico de comandas com filtros.
- Configurações para exportar e restaurar dados de demonstração.
- Painel do futuro agente, sem simular respostas de IA nem expor chave de API.

**Tudo neste momento é local:** `localStorage` via Zustand. O cadastro de uma empresa não cria um tenant real, o fechamento de uma comanda não recebe pagamentos e o painel não oferece autenticação segura.

## Estrutura

```text
src/
  app/                 navegação e layout
  components/
    ui/                shadcn/ui oficial
    shared/            blocos visuais Planora
  features/
    overview/          dashboard Superadmin
    companies/         diretório e cadastro
    food/              mesas, comandas e itens
    settings/          preferências demonstrativas
  lib/                 domínio, regras, store, fixtures e testes
  styles/              ajustes visuais mínimos
```

## Segurança e roadmap

Para produção, desenvolver backend isolado, PostgreSQL com controles multi-tenant, login por telefone, MFA opcional, RBAC server-side, provisionamento idempotente, transações operacionais, auditoria, impressão térmica com fila confiável, mensageria/eventos em tempo real, testes de autorização e concorrência e observabilidade. A futura IA deverá usar Gemini somente no servidor, com acesso por ferramentas autorizadas e auditoria.

O código legado foi preservado na branch `backup/planora-legacy-2026-11-15`. A marca permanece **Planora**, sem “2.0” no nome.
