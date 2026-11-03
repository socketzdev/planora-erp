# Modelo atual

Em 02/11/2026, além de `foundation_version`, existem tabelas SQL versionadas de identidade, convites, autenticação multifator, papéis internos, catálogo, tenants, empresas, filiais, vínculos e escopos. `tenant_id` integra as chaves de empresa e filial; as políticas RLS protegem as leituras atualmente expostas, com a limitação documentada de variáveis de contexto definidas pelo runtime. Ainda não existem tabelas de planos, assinaturas, faturas ou pagamentos. Consulte a [auditoria](../progress/2026-11-02-auditoria-nucleo-saas.md). O parágrafo a seguir registra o estado inicial histórico.

A única tabela criada é `foundation_version` (id inteiro, versão inteira), registro técnico sem dados de cliente. É criada pela migration, cujo histórico pertence ao papel de migração. Não há tabelas de tenant nem RLS ainda. PostgreSQL NUMERIC e regras de precisão serão definidos por domínio; nenhuma retenção de dados comerciais foi implementada.
