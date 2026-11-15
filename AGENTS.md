# Regras do Planora (obrigatórias)

1. Produto e repositório se chamam **Planora**. Não usar “Planora 2.0” no nome.
2. Escopo atual: **login com backend real e Superadmin / Visão geral**, com cadastro mínimo de empresas. Não criar ERP Food operacional, billing ou outros módulos sem pedido explícito.
3. Design base: shadcn/ui, estilo radix-nova, preset b2pjIZwOW, branco e verde equilibrados. Usar a referência do dashboard financeiro para o Superadmin, sem copiar a marca original.
4. Preferir componentes shadcn/ui em src/components/ui e suas primitivas Radix para controles, acessibilidade e consistência. Estilos específicos do layout são permitidos de forma organizada.
5. Código modular: API em server/, testes em tests/, UI em src/, documentação em docs/.
6. Não criar rotas ou funções que aparentem estar operacionais se não estiverem conectadas ao backend. Áreas futuras devem ficar desativadas e identificadas.
7. Nunca armazenar senhas, segredos MFA ou sessões em localStorage; sessão por cookie HttpOnly validado no servidor.
8. Nenhum segredo no frontend; .env, data/ e backups fora do Git.
9. Mudanças de autenticação/autorização exigem testes de integração; não declarar produção homologada sem os gates de docs/TESTING.md.
10. Superadmin exige papel confirmado pelo servidor. Contas criadas por CLI têm papel user por padrão. Promoção é exclusivamente offline pela CLI e revoga sessões.
11. Qualquer futura operação multitenant precisa autorização e isolamento de empresa no servidor, nunca apenas na interface.
12. Métricas devem vir do banco; não exibir receita, crescimento ou empresas fictícias como números reais.
