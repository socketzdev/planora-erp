# Operação e recuperação

## Uso inicial

npm ci
npm run auth:setup
npm run auth:create -- email@dominio.com
npm run auth:grant-superadmin -- email@dominio.com

Inicie API e frontend separadamente com npm run dev:api e npm run dev, e acesse localhost:5173.

Para atualizar uma instalação existente, faça e verifique um backup antes de subir a nova versão. A inicialização aplica migrações aditivas (schema_migrations versão 3); não execute downgrade do banco sem plano de rollback.

Para senha perdida: npm run auth:reset -- email. Para MFA perdido após identificação autorizada: npm run auth:disable-mfa -- email. Ambos são comandos de terminal, não endpoints públicos.

## Auditoria

auth_audit guarda eventos de login, senha, sessões, MFA e limites de tentativas. admin_audit guarda empresa afetada, ator, evento e data em mudanças administrativas. Restrinja acesso ao banco e não registre segredos.

## Backup criptografado e recuperação

npm run backup:setup
npm run backup:create
npm run backup:verify -- backups/NOME.encrypted
npm run backup:restore -- backups/NOME.encrypted /tmp/planora-restaurado.sqlite

BACKUP_ENCRYPTION_KEY deve ser diferente de MFA_ENCRYPTION_KEY. A ferramenta usa SQLite online backup, AES-256-GCM, verificação de integridade e recusa sobrescrever arquivo existente. Diretório temporário só é acessível ao operador e apagado ao final; criptografia de disco é recomendada.

Para restaurar produção: pare API, faça uma cópia íntegra do banco atual, valide backup com verify, restaure para novo caminho, confira conteúdo e permissões, substitua manualmente com o serviço parado e teste login. Nunca mexa em banco ativo. Mantenha cópia offsite e a chave MFA segura.

A automação de backup pode usar deploy/planora-backup.timer com systemd. Configure usuário e armazenamento conforme seu servidor; sem instalação do serviço o agendamento NÃO está ativo.

## Incidentes

Isole o serviço; preserve logs e banco para investigação; revogue sessões comprometidas; redefina senhas após verificação de identidade; re-enrole MFA se necessário; avalie os registros auth_audit e admin_audit; comunique afetados conforme obrigações.
