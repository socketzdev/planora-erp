# Arquitetura da reconstrução

## Meta
SaaS ERP multiempresa com Superadmin, módulos verticais (inicialmente Planora Food) e UX leve em desktop e celular.

## Stack da interface
Vite + React + TypeScript + shadcn/ui (preset b2pjIZwOW) + Tailwind CSS + lucide-react + React Router + Zustand.

## Contratos de domínio (fase inicial)
- Empresa: id, nome, slug, telefone, status e timestamp.
- Mesa: id, identificação, capacidade.
- Comanda: id, mesa, itens com quantidade e preço unitário, estado aberta/fechada.
- Produto: id, descrição, categoria e preço em centavos (nunca ponto flutuante para valores persistidos).

## Invariantes
- Dados atuais são demonstração local, sem confiança de segurança ou durabilidade.
- Nenhuma operação em dinheiro real ou provisionamento de tenant foi implementada.
- Quantidade de item inteira e positiva; preços em centavos inteiros não negativos.
- Não usar status visual para inferir permissões.
- Mudanças futuras exigem autorização server-side e transações idempotentes.

## Backend futuro
`apps/api` ou serviço equivalente isolado, Postgres com políticas de isolamento por tenant testadas, autenticação por telefone com provedor verificável, MFA opcional, serviços de domínio, auditoria, fila transacional para impressoras, eventos em tempo real, testes de concorrência e processo de migração versionado.

## Diretriz de UX
Menos decoração, mais hierarquia. Sidebar limpa, superfícies brancas, espaçamento generoso, ações identificáveis, estados vazios claros e comportamento responsivo.
