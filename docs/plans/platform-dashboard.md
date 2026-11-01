# Painel da plataforma

Objetivo: criar o painel administrativo do Planora coerente com o login, sem confundir acesso autenticado com privilégio. A identidade visual usa o mesmo marfim, verde suave e Albert Sans. Dados reais serão mostrados apenas quando os módulos correspondentes existirem.

- Área exclusiva para a equipe interna; contas comuns recebem acesso negado no servidor.
- Papel de superadministrador explícito no banco, concedido apenas por operação administrativa controlada, sem cadastro público.
- MFA é obrigatório conforme C06: enquanto não houver comprovação por sessão, operações privilegiadas permanecem bloqueadas.
- Navegação e indicadores ainda sem implementação apresentam estado indisponível, sem números fabricados.
- Testar ausência de sessão, sessão comum, superadministrador sem MFA e tentativa de acessar API diretamente.
