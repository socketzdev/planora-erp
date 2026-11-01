# Modelo atual

A única tabela criada é `foundation_version` (id inteiro, versão inteira), registro técnico sem dados de cliente. É criada pela migration, cujo histórico pertence ao papel de migração. Não há tabelas de tenant nem RLS ainda. PostgreSQL NUMERIC e regras de precisão serão definidos por domínio; nenhuma retenção de dados comerciais foi implementada.
