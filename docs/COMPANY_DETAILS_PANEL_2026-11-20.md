# Painel de detalhes por empresa no Superadmin

**Data:** 20/11/2026  
**Branch:** `feat/superadmin-company-details-panel-20261120` (empilhada sobre `feat/billing-recovery-plan-management-20261120`)  
**Objetivo:** acessar todas as funcionalidades **administrativas existentes** da empresa selecionada sem criar sessões de impersonação e sem permitir o acesso cruzado a dados operacionais.

## Fluxo do produto

1. O usuário administrador entra em **Empresas**, busca o negócio normalmente e clica no **nome**. Os botões existentes de edição, estrutura, WhatsApp, ativar/desativar e exportar CSV permanecem.
2. A rota de detalhe `/superadmin/companies/:id` consulta `GET /api/admin/companies/:id/details`, mostra nome, contato, slug técnico, ID, data, cadastrante, status, idioma, moeda, fuso, vínculos, licença e status do workspace. A área de histórico busca atividades reais paginadas.
3. **Abrir painel** leva a `/superadmin/companies/:id/painel`. O banner deixa explícito que é uma visão **administrativa**, não a sessão do proprietário. Equipe e convites usam os endpoints administrativos já existentes; fuso pode ser atualizado por um `PATCH` transacional. Cadastro inativo exibe dados e bloqueia gestão da equipe.
4. Voltar à lista, voltar a detalhes, navegar pela sidebar e usar histórico do navegador preservam a hierarquia de rotas. URLs podem ser carregadas diretamente, desde que o servidor SPA esteja configurado.
5. `viewer` pode inspecionar, mas não modificar. `owner` e `admin` podem alterar as preferências permitidas e gerir a equipe nos limites dos serviços existentes.

## Arquivos

- `src/components/superadmin/company-details-page.tsx`: estado de carregamento, erro/retry, cartões com dados reais, detalhes/painel, equipe, histórico, fuso, status e edição.
- `src/components/superadmin/companies-page.tsx`: nome da empresa clicável sem alterar estrutura existente.
- `src/components/superadmin/dashboard.tsx`: roteamento sem React Router, rotas diretas, popstate e scroll.
- `src/lib/auth-client.ts`: contratos tipados e cliente.
- `server/admin.mjs`: `getAdminCompanyDetails` com seleção de metadados por UUID.
- `server/tenancy.mjs`: `updateAdminCompanyTimezone` de uso exclusivamente administrativo, com transação, autorização transacional, status ativo e auditoria.
- `server/app.mjs`: endpoints REST com autenticação, Origin e tratamento de erros.

## Matriz de segurança

| Operação | Owner plataforma | Admin plataforma | Viewer plataforma | Usuário de empresa sem Superadmin |
|---|---|---|---|---|
| Consultar detalhes | Sim | Sim | Sim | 403 |
| Abrir painel administrativo | Sim | Sim | Somente leitura | Não |
| Ver equipe | Sim | Sim | Sim | Não por esta rota |
| Atualizar fuso | Sim | Sim | 403 | 403 |
| Atualizar fuso da empresa inativa | 404 | 404 | 403 | 403 |
| Usar `/api/tenants/:id/workspace` sem vínculo de membro | 404 | 404 | 404 | 404 |

Nenhuma ação cria token de impersonação, injeta membership, altera `role` ou usa a API privada do tenant em nome do proprietário. O identificador de empresa só determina o alvo, nunca concede privilégios. Todas as gravações revalidam autorização em transação, e alterações de fuso geram `tenant_audit` e `admin_audit`. Não retornar dados de clientes, pedidos ou pagamentos operacionais nesse endpoint.

## Escopo ainda indisponível

O painel não é o aplicativo Food. Não há PDV, gestão operacional de mesas, comandas, pedidos, estoque, impressão nem cobrança real habilitados. A licença exibida é o contrato do módulo de assinaturas, não comprovante de pagamento. Não usar este fluxo para entrar silenciosamente na conta pessoal do cliente.

## Plano de testes e qualidade

Testes HTTP novos: `node --test tests/company-admin-panel.test.mjs`, incluindo leitura precisa por UUID, falso cross-tenant, autenticação, viewer, Origem inválida, payloads inválidos, atualização auditada, repetição no-op, empresa inativa e sessão revogada.

Teste Playwright novo em `tests/e2e/superadmin.spec.ts`: cadastra empresa, navega por clique, abre painel, salva fuso no backend, recarrega, testa link direto e histórico do navegador.

Gates para concluir antes de merge: `npm test`, `npm run lint`, `npm run build`, `npm run test:production`, `npm run test:e2e`, `npm run test:compat`, `npm audit`, revisão independente e CircleCI no SHA exato. **Os testes adicionados nesta branch ainda não foram executados**, pois a conta Vercel Sandbox atingiu a cota Hobby; não contar testes escritos como aprovados. A PR base #138 também apresenta um cenário Playwright pendente no refresh do Financeiro. Manter esta entrega como draft/NO-GO.

## Skills e referências

- [emil-design-eng](https://github.com/emilkowalski/skills/tree/main/skills/emil-design-eng): layout, clareza, estado e interações cuidadas.
- [systematic-debugging e test-driven-development](https://github.com/obra/superpowers): estabelecer causa, teste, correção e regressão.
- [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html): autorização por recurso, escopo de empresa e rastreabilidade.
