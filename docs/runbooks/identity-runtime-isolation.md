# Implantação da identidade PostgreSQL dedicada (Planora)

> **Situação:** proposta no PR #69, dependente do PR #65. Não executar em produção sem responsável técnico, backup verificado e revisão independente. As migrações 0086/0087 alteram privilégios e exigem **janela de manutenção** para evitar incompatibilidade entre aplicação antiga e permissões novas.

## Modelo de segurança

- `planora_runtime`: API Food e transações tenant, com leitura mínima de `user`; sessões são validadas por função SQL de escopo mínimo, sem leitura direta de tokens nem escrita de identidade.
- `planora_identity`: Better Auth, criação por convite e manutenção de credenciais, sessões e fatores; não deve ter privilégios em tabelas de tenant/empresa/caixa.
- `planora_control`: funções administrativas restritas; independente do writer de identidade.
- `planora_migration`: somente migrações controladas fora da aplicação HTTP.

A leitura do segredo TOTP pela API Food é substituída por uma função SQL que retorna apenas `verified`. O código de login/MFA consulta a identidade, não o runtime. Nem essa separação substitui proteção contra credencial de identidade comprometida.

## Pré-requisitos

1. Confirmar backup completo, checksum, restore isolado e plano de rollback **roll-forward**; documentar RPO/RTO.
2. Criar papel `planora_identity` pelo DBA (login, sem superuser, sem BYPASSRLS, sem CREATE, sem herdar os papéis runtime/control/migration). A senha deve ser aleatória e diferente de `planora_runtime`, guardada em gestor de segredos; não executar SQL com senha em logs de aplicação.
3. Configurar URLs do **mesmo servidor, banco, porta e opções**, com usernames distintos. O validador rejeita parâmetros libpq que tentem substituir usuário ou host.
4. Agendar janela de manutenção, porque aplicação antiga perde a capacidade de escrever sessões após a migração 0086.
5. Revisar os grants 0086 e a função SECURITY DEFINER de 0087 com outro revisor antes de executar.

## Sequência

1. Parar novas requisições de autenticação e criação de convite; drenar conexões HTTP e jobs relevantes.
2. Aplicar migrações 0086/0087 usando exclusivamente `planora_migration` após a criação do novo papel. O migrador falha se o papel não existir.
3. Disponibilizar nova versão da API com `DATABASE_URL=...planora_runtime...` e `IDENTITY_DATABASE_URL=...planora_identity...`; reiniciar todos os processos, sem misturar versões antigas e novas.
4. Conferir `has_table_privilege`: runtime **não** pode INSERT/UPDATE/DELETE em user, account, session, verification, rateLimit, twoFactor e invitation, nem SELECT password, token ou secret. Identity só pode escrever tabelas do domínio de autenticação.
5. Executar testes de login/senha, convite, redefinição, 2FA, renovação/revogação de sessões, acesso Food, Superadmin, troca de filial e sessão expirada.
6. Conferir os logs sem imprimir cookies, tokens, senhas ou segredos. Manter monitoramento de erros SQL 42501 por recurso após o corte.
7. Registrar versão implantada, hora, operador, aprovadores e evidências em trilha de auditoria independente.

## Reversão e incidentes

Não restaurar automaticamente DML do runtime se houver erro de login: isso elimina a fronteira criada. Em caso de falha, interromper tráfego autenticado, investigar qual permissão falta e realizar uma correção limitada com revisão explícita. A migração é projetada para avanço controlado, não para downgrade permissivo. Restores nunca devem sobrescrever dados reais sem autorização operacional.

## Ainda pendente

Recuperação administrativa de MFA com dupla aprovação e evidências independentes (#67); testes físicos de rede/mobile/impressão e carga (#68); credenciais e rotação em uma infraestrutura real. CI verde valida o comportamento do banco **de teste**, não a implantação.
