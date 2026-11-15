# Operação e recuperação

## Primeira instalação

1. `npm install` instala apenas dependências da interface. A API usa módulos nativos do Node.js.
2. `npm run auth:setup` gera `.env` com chave MFA AES-256 aleatória; não sobrescreve um `.env` existente.
3. `npm run auth:create -- email@dominio.com` solicita uma senha forte sem eco.
4. `npm run dev:api` sobe a API em `127.0.0.1:8787`.
5. `npm run dev` sobe a interface Vite em `localhost:5173`; o proxy `/api` é de mesma origem.
6. Verifique: login com credenciais corretas, senha errada, `/api/auth/me`, sair, nova entrada e sessão antiga revogada.

## Perda de senha

Um operador com acesso restrito ao servidor executa:

```bash
npm run auth:reset -- email@dominio.com
```

A senha é solicitada sem eco; todas as sessões antigas são revogadas. Se o autenticador continuar habilitado, ele ainda será exigido no próximo login.

## Perda do autenticador e de todos os códigos de recuperação

Somente após confirmar a identidade do titular por procedimento **externo** confiável, operador autorizado pode executar:

```bash
npm run auth:disable-mfa -- email@dominio.com
```

Isso revoga todas as sessões e produz um evento auditável. Nunca automatizar esse procedimento a partir de um pedido de visitante anônimo. O usuário deve ativar 2FA novamente depois.

## Eventos de autenticação

Tabela `auth_audit`: `auth.user_created`, `auth.login_success`, `auth.login_failed`, `auth.mfa_failed`, `auth.password_changed`, `auth.password_reset_by_operator`, `auth.mfa_enrollment_started`, `auth.mfa_enabled`, `auth.mfa_disabled`, `auth.mfa_disabled_by_operator`, `auth.mfa_recovery_rotated`, `auth.sessions_revoked`.

Não há exportação pública nem leitura de eventos pela API neste estágio. O banco local deve permanecer restrito ao processo e aos administradores do servidor.

## Backup e restauração

- **Nunca faça cópia inconsistente de um SQLite em execução**: o journal WAL pode conter alterações pendentes. Use a API oficial SQLite backup ou pare a API e faça cópia consistente do arquivo e seus estados.
- Guarde backups do banco criptografados, separados da chave `MFA_ENCRYPTION_KEY`.
- Para restaurar, pare a API, restaure banco e a mesma chave, revise permissões e teste um login existente.
- Caso **a chave MFA seja perdida**, os segredos TOTP cifrados e códigos de recuperação não poderão ser verificados; será necessário procedimento de recuperação autorizado. Não tente substituir a chave no `.env` sem planejamento.
- Defina RPO/RTO, testes periódicos de restauração e retenção antes de produção.

## Incidente de segurança

1. Isolar o serviço na rede e preservar uma cópia segura dos logs/banco para investigação.
2. Revogar sessões comprometidas; redefinir senhas com verificação de identidade independente.
3. Se a chave MFA vazar, preparar rotação segura e re-enrolamento de fatores, não simplesmente trocá-la.
4. Verificar auditoria e limites de tentativas; corrigir a causa raiz.
5. Fazer comunicação e documentação conforme legislação/política aplicável.

## Não usar em produção antes de

- TLS e cabeçalhos no proxy, proteção de acesso ao banco e segredos, backups testados.
- Tests end-to-end da interface instalada, testes de concorrência, auditoria de dependências e pentest apropriado.
- Migrações versionadas da base, política de atualização, monitoramento e estratégia para múltiplas instâncias se necessário.
