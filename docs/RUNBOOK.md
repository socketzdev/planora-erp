# Runbook operacional: manutenção, contas, backups e incidentes

> Este é o manual de operação **do Superadmin local**. Não representa deploy aprovado para produção. Antes de tocar banco, chaves ou sessões, leia [SECURITY.md](SECURITY.md), [DATABASE.md](DATABASE.md) e [DEPLOYMENT.md](DEPLOYMENT.md).

## Pré-voo do operador

1. Confirmar ambiente, branch/commit, `NODE_ENV`, `APP_ORIGIN`, `AUTH_DATABASE_PATH` e usuário do SO.
2. Verificar se existe backup criptografado **recente e validado**, com chave recuperável fora do servidor.
3. Confirmar que `MFA_ENCRYPTION_KEY` original está disponível. Nunca regenerá-la apenas por ter perdido `.env`.
4. Identificar se a operação afeta usuários, sessões, empresa ou schema; avisar que mudanças de papéis e senha podem revogar sessões.
5. Registrar data/operador/motivo/efeitos, nunca valores secretos.

## Instalação local inicial

~~~bash
npm ci
npm run auth:setup
npm run auth:create -- email@dominio.com
npm run auth:grant-superadmin -- email@dominio.com
~~~

Use `auth:setup` **somente se .env ainda não existir**. Usuário nasce `role=user` e promoção a Superadmin é uma ação separada no terminal; requer conta existente e revoga sessões.

Abrir dois terminais:

~~~bash
npm run dev:api
npm run dev
~~~

Verificar `http://127.0.0.1:8787/api/health` e acessar `http://localhost:5173`. Conferir que o operador vê Superadmin, rotas empresas e segurança. `APP_ORIGIN` precisa ser exatamente a origem usada no browser.

## Operações recorrentes

**Diárias (quando existir servidor real):** consultar disponibilidade/erros, falhas 401/403/429, logs de auditoria, uso de disco/WAL e última execução de backup + offsite. Nenhuma automação de monitoramento está instalada pelo repositório.

**Semanais:** verificar restore amostral de backup num ambiente separado, estado de dependências, datas de retenção, integridade do DB e contas com privilégio Superadmin. Auditar criação/ativação de empresas e eventos sensíveis.

**Antes de atualizar:** versionar código, gerar backup, validar `verify`, ensaiar migração com cópia do DB, confirmar chaves de MFA/backup e plano de rollback, executar testes de release.

## Gestão de contas e sessões

~~~bash
npm run auth:create -- usuario@dominio.com
npm run auth:reset -- usuario@dominio.com
npm run auth:grant-superadmin -- usuario@dominio.com
npm run auth:revoke-superadmin -- usuario@dominio.com
npm run auth:disable-mfa -- usuario@dominio.com --requested-by superadmin@dominio.com # passo 1 da recuperação em duas pessoas (#67); depois aprovar via API e executar: node server/cli.mjs disable-mfa --execute <request-id>
~~~

- Comandos requerem acesso local autorizado; novos usuários/senhas usam prompt de terminal **sem eco**, não argumentos.
- Reset de senha encerra sessões; grant/revoke de role encerra sessões. Desativação de MFA por operador só após **validação de identidade**, solicitação em duas pessoas (#67) e registro do incidente.
- Não existe endpoint público de cadastro, recuperação ou role. Não criar atalhos inseguros no frontend.

## Backup, verificação e restauração

~~~bash
npm run backup:setup
npm run backup:create
npm run backup:verify -- backups/ARQUIVO.encrypted
npm run backup:restore -- backups/ARQUIVO.encrypted /tmp/planora-copia.sqlite
~~~

- `backup:setup` gera `BACKUP_ENCRYPTION_KEY` **diferente** da chave MFA e só deve ser executado uma vez; cópia offline obrigatória.
- Snapshot é consistente via SQLite online backup; cifrado AES-GCM e checado com `PRAGMA integrity_check`/`foreign_key_check`.
- Rotina recusa sobrescrever backup/arquivo de destino. Não usar `cp` sobre base viva nem remover WAL/SHM sem plano.
- Para restaurar: **parar API**, preservar DB atual e .env, verificar backup, restaurar para novo arquivo, validar integridade/permissões, substituir com serviço parado e confirmar login/empresas. Ter plano para retornar ao original.
- `deploy/planora-backup.service` e `deploy/planora-backup.timer` são **modelos**: configurar usuário, diretórios, frequência, alertas e armazenamento offsite antes de ativar. O repo não inicia isso sozinho.

## Auditoria

- `auth_audit` registra login, senha, MFA, sessão e limites; retenção de registros auth (~90 dias) no processo de limpeza.
- `admin_audit` guarda operador, empresa, evento e detalhe limitado (`previousStatus`, `status`) para transições. Não registrar dados pessoais desnecessários ou segredos.
- No backend, `pruneOldData` roda na inicialização e a cada 100 mutações autenticadas do tipo tratado pelo roteador; não confundir com daemon independente agendado.

## Incidente: padrão mínimo

1. Classificar impacto e conter acesso comprometido; não apagar evidências ou logs úteis.
2. Preservar snapshot seguro, logs sem segredos, timestamps, SHA da aplicação, origem e possíveis alterações.
3. Revogar sessões do usuário, redefinir credenciais e MFA após checar identidade; isolar servidor/segredos se necessário.
4. Verificar `admin_audit` e `auth_audit` para delimitar ações.
5. Validar integridade do DB, backups, chaves e disponibilidade depois da correção.
6. Registrar incidente e comunicações cabíveis conforme obrigações legais; criar testes de regressão e atualizar [AI_HANDOFF.md](AI_HANDOFF.md).

## Não confundir limitações

- `GET /api/health` apenas consulta SQLite.
- Estado `active` de empresa é cadastral; `setup_status` continua não configurado.
- Não há financeiro real, KDS, PDV ou WhatsApp. Não conduzir operação de cliente real com módulos inexistentes.
- O CI do GitHub permanece sem runner em 2026-11-16; confira [TROUBLESHOOTING.md](TROUBLESHOOTING.md) antes de afirmar que passou.
