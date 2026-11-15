# Planora

**Planora** é um ERP SaaS em reconstrução, com uma interface administrativa moderna, minimalista e responsiva. Este repositório é uma nova base, não uma migração do código antigo.

## Estado atual

A nova base contém navegação, Superadmin, empresas, Planora Food (mesas e comandas) e configurações. **O estado é uma demonstração local em localStorage.** Criar empresa e fechar comanda aqui não provisiona infraestrutura, emite documentos, registra pagamentos reais ou autentica usuários. Não use esta base com dados reais até integrar e testar o backend seguro.

## Design system

O scaffold e os componentes são gerados pelo shadcn/ui, usando o preset oficial `b2pjIZwOW` e Vite:

```bash
npx shadcn@latest init --preset b2pjIZwOW --template vite --name planora --no-monorepo
```

A branch de reconstrução utiliza um workflow descartável para executar esse comando, instalar os componentes de interface e validar a compilação.

## Rodar no computador

Requer Node.js 22+ e npm.

```bash
npm ci
npm run dev
```

Abra o endereço indicado pelo Vite (normalmente `http://localhost:5173`). Para validar: `npm run build` e `npm test`.

## Organização

- `src/app`: layout, roteamento e navegação.
- `src/components/ui`: componentes gerados pelo shadcn (não reescrever sem necessidade).
- `src/components/shared`: componentes visuais reutilizáveis do Planora.
- `src/features`: recursos organizados por domínio.
- `src/lib`: tipos, dados de demonstração, store e regras puras.
- `src/styles`: personalização mínima sobre os tokens do preset.

## Próximas etapas até produção

Criar backend e banco multi-tenant com isolamento comprovado, autenticação real (com MFA opcional), autorização por função, provisionamento idempotente, operações Food transacionais, impressão confiável de comandas, auditoria, testes de integração, migrações, observabilidade e controles de segurança. O aplicativo atual é uma base frontend funcional, **não um ERP pronto para produção**.

## Segurança

Não inclua credenciais de banco, tokens, chave Gemini ou segredos no frontend. Usar rotas protegidas na interface não substitui autorização no servidor. O código antigo está preservado apenas na branch `backup/planora-legacy-2026-11-15`.
