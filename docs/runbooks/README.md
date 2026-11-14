# Backup e restauração do Planora

**Procedimento automatizado de exercício, não homologação de produção.** Os scripts são conservadores: não criam base, não apagam dados, não sobrescrevem backup e só restauram em um banco vazio chamado `planora_restore_*`.

## Requisitos

PostgreSQL client `pg_dump`, `pg_restore`, `psql` da versão compatível com o servidor, `sha256sum`, espaço disponível e uma identidade de **backup dedicada**. Como o Planora usa RLS forçada, a conta de migração não é suficiente: a identidade de backup precisa de leitura de todos os objetos e `BYPASSRLS`, sem permissões de escrita. O acesso é extremamente sensível e deve ter armazenamento de segredo separado, auditoria e rotação. **Nunca** conceder `BYPASSRLS` ao runtime ou ao papel de migração. Credenciais ficam em variáveis `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD` ou `PGPASSFILE`; **não** incluir senhas em comandos publicados, scripts ou histórico.

A criação de backups copia o banco completo, incluindo senhas derivadas, sessões, clientes, telefones e valores. O comando `pg_dump` mantém `row_security=off` por padrão para **falhar** se a conta de backup não puder enxergar todas as linhas; não alterar para `--enable-row-security`, pois um dump incompleto poderia aparentar sucesso. Usar permissões restritas, criptografia fora do script, armazenamento externo com retenção, controle de acesso e alertas; não salvar dumps no Git.

## Backup

Preparar um diretório somente do operador. Por exemplo, com variáveis `PG*` configuradas para a **origem**, executar:

```bash
mkdir -p -m 700 "$HOME/planora-backups"
./scripts/backup-planora.sh "$HOME/planora-backups/planora-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

O script cria `.dump` e `.dump.sha256` com permissão `600`, valida `pg_restore --list` e nunca sobrescreve arquivos existentes. O checksum detecta alterações acidentais, mas **não é autenticação criptográfica** contra atacante que possa editar ambos.

## Exercício de restauração

Criar previamente, de forma autorizada, um banco **novo e vazio** chamado `planora_restore_20261113`, com roles e configuração apropriadas. Nunca usar base de cliente em funcionamento. Configurar variáveis `PG*` para este **destino** e executar:

```bash
PLANORA_RESTORE_ACK=restore-into-isolated-database \
  ./scripts/restore-planora.sh "$HOME/planora-backups/ARQUIVO.dump"
```

O script verifica SHA-256, cabeçalho TOC e ausência de tabelas; depois executa `pg_restore --single-transaction --exit-on-error --no-owner` e confirma quatro tabelas essenciais. Recusa bancos de outro nome, existentes com dados e arquivos sem checksum.

**Importante:** a base destino deve ser criada com os mesmos papéis SQL esperados pelo esquema e não deve estar em uso. `--no-owner` faz os objetos restaurados pertencerem ao papel autenticado; neste projeto o papel recomendado é `planora_migration`. Depois do restore, verificar funções `SECURITY DEFINER`, RLS, privilégios, versões de extensão, tabelas de autenticação, chaves de criptografia externas e contagem de registros. A restauração **não** recupera os segredos armazenados fora do banco, configurações do proxy, arquivos físicos da impressora ou outros serviços externos.

## Critérios de produção ainda pendentes

1. Fazer restauração programada com amostra real anonimizada e verificar funcionamento ponta a ponta.
2. Registrar RPO/RTO, responsável, alertas de falhas, armazenamento fora do host, criptografia, retenção e acesso de emergência.
3. Validar replicação e rotação de segredos; testar rollback de migrações e indisponibilidade parcial.
4. Nunca apontar clientes para banco restaurado sem plano de corte, reconciliação e aprovação humana.

## CI

O GitHub Actions roda um smoke test: cria uma tabela-prova no `planora_test`, produz um backup completo, restaura em `planora_restore_ci` novo e confirma o valor restaurado. Isso verifica o caminho feliz isolado, não disponibilidade nem recuperação de produção.

- [Impressão térmica ESC/POS](thermal-printer.md): instalação, limites, recuperação e checklist físico.

- [Fichas técnicas e estoque Food](food-stock-recipes.md): configuração, baixas transacionais, cancelamentos e riscos operacionais.

- [Caixa Food por turno](food-cash-shifts.md): abertura, sangria, suprimento, dinheiro recebido e conferência física.

- [Reservas internas de mesas](food-reservations.md): horários, conflitos, histórico, segurança e operação humana.

- [Despacho automático de comandas](food-auto-print-dispatch.md): reserva por terminal, tentativa auditada, retomada segura e confirmação física.

- [Recebimentos parciais e estornos](food-partial-payments.md): registro por etapas, anti-duplicidade, valores em centavos e caixa.

- [Tempo real por SSE no Planora Food](food-realtime-sse.md): invalidações por filial, ressincronização e segurança mobile.

- [Separação do runtime e credencial de identidade](identity-runtime-isolation.md): plano de implantação, verificação de permissões, falhas e recuperação segura.

- [Recuperação de MFA com dois custodiantes e auditoria externa](mfa-recovery-dual-control.md): procedimento offline, requisitos de identidade e evidências.
- [Homologação Food em staging](food-staging-acceptance.md): SSE, consultas volumosas, impressoras e celulares físicos.

- [Planora Food RC1: portões de liberação](release-rc1-20261114.md): evidências mínimas, staging isolado, segurança, hardware, backup e decisão de publicação.

- [Planora em produção local HTTPS](localhost-production.md): modo produção sem hospedagem, banco isolado, Caddy, primeiro administrador, testes, recuperação e limitações.
