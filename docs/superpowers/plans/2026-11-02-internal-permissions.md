# Permissões internas e registro de concessões

**Objetivo:** separar a identidade do administrador das permissões necessárias a cada leitura já implementada e registrar alterações diretas de concessão no banco.

**Arquitetura:** papéis, permissões e vínculos ficam em tabelas de leitura para o runtime; somente a credencial proprietária pode alterar concessões. Cada rota valida MFA e permissão no servidor. Alterar uma concessão renova a geração do papel e invalida provas anteriores. Um registro técnico de mudanças é criado por trigger sob a identidade da conexão de banco; ainda não substitui auditoria de operador humano.

**Critérios:** acesso à visão geral e ao catálogo tem permissões separadas; usuários sem permissão recebem 403; troca de papel invalida prova e autorização anteriores; runtime não consegue conceder papéis ou alterar registros; bootstrap local atribui o papel de administrador da plataforma. A interface só oferece o catálogo a quem tem permissão. O papel de recuperação não é atribuído automaticamente.

**Limites:** o fluxo de concessão com identificação e justificativa do operador, aprovação, sessão interna independente e isolamento tenant ainda não existem e continuam bloqueadores para operações administrativas reais.

**Verificação:** testes de banco e HTTP com dois perfis, ausência de papel, alteração e revogação, prova MFA anterior, privilégios SQL e registros de concessão; build, lint e integração PostgreSQL.
