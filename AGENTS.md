# Regras do Planora (obrigatórias)

1. Produto e repositório se chamam **Planora**. Não usar “Planora 2.0” no nome.
2. Interface atual: **somente login**. NÃO desenvolver Superadmin, dashboard, ERP ou Food até pedido explícito.
3. Visual: bloco oficial shadcn/ui `login-01` e preset exato `b2pjIZwOW`; não reinterpretar o estilo nem introduzir CSS antigo.
4. Qualquer componente visual novo deve vir do shadcn/ui, preservando os tokens e acessibilidade originais.
5. Código modular: API em `server/`, testes em `tests/`, UI em `src/`, documentação em `docs/`.
6. Não criar rotas, navegação, campos ou telas que não estejam no escopo solicitado.
7. Nunca armazenar senhas, segredos MFA ou sessões em localStorage; sessão por cookie HttpOnly validado no servidor.
8. Nenhum segredo no frontend; `.env`, `data/` e backups fora do Git.
9. Mudanças de autenticação exigem testes de integração e revisão de segurança; não afirmar que está pronto para produção sem os gates em `docs/TESTING.md`.
10. Não criar cadastro público automático nem superadmin nesta etapa. Contas são provisionadas pela CLI local.
11. Em novas features, autorização e isolamento de empresas devem existir no servidor, não só em componentes de interface.
