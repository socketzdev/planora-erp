# Catálogo de papéis no Superadmin

Expor no painel uma consulta de leitura aos papéis internos e às permissões efetivamente cadastradas. A operação terá permissão própria, exigirá sessão, papel e MFA no servidor e não permitirá conceder ou revogar acesso. A interface deverá respeitar a mesma permissão, informar estados vazios e de erro e identificar o papel reservado à recuperação. Alterar as permissões cadastradas deve invalidar provas MFA anteriores como nas demais políticas.

Verificar chamadas sem sessão, sem permissão e sem MFA; perfil autorizado, papel de recuperação e dados retornados; build, lint, tipos, testes e integração PostgreSQL. A gestão de operadores, aprovações e auditoria independente permanece fora desta etapa.
