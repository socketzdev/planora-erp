#!/usr/bin/env bash
# Restauração apenas em base nova/isolada com nome reservado para verificação.
# Nunca faz DROP, não cria bancos nem toca base de origem.
set -euo pipefail
umask 077

if (( $# != 1 )) || [[ -z "${PGDATABASE:-}" || -z "${PGUSER:-}" ]] || [[ "${PGDATABASE:-}" != planora_restore_* ]] || [[ "${PLANORA_RESTORE_ACK:-}" != 'restore-into-isolated-database' ]]; then
  printf 'Uso seguro: PGDATABASE=planora_restore_NOME PLANORA_RESTORE_ACK=restore-into-isolated-database ./scripts/restore-planora.sh ARQUIVO.dump\n' >&2
  exit 64
fi
for command in pg_restore psql sha256sum; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Comando necessário ausente: %s\n' "$command" >&2
    exit 69
  fi
done
archive=$1
if [[ ! -f "$archive" || ! -f "$archive.sha256" ]]; then
  printf 'Backup ou checksum ausente. A restauração exige ambos.\n' >&2
  exit 66
fi
dir=$(cd -- "$(dirname -- "$archive")" && pwd -P)
name=$(basename -- "$archive")
(cd -- "$dir" && sha256sum --check --status -- "$name.sha256") || {
  printf 'Checksum do backup inválido. Nada foi restaurado.\n' >&2
  exit 65
}
pg_restore --list "$archive" >/dev/null || {
  printf 'Arquivo de backup não é um dump PostgreSQL válido.\n' >&2
  exit 65
}
# Verificar base realmente vazia antes de sequer executar o pg_restore.
# Exclui catálogos do PostgreSQL e considera tabelas em todos os schemas.
tables=$(psql --no-psqlrc --no-password --tuples-only --no-align --set=ON_ERROR_STOP=1   --command="SELECT count(*) FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema')
      AND n.nspname NOT LIKE 'pg_toast%'
      AND c.relkind IN ('r','p','m','f')")
if [[ "$tables" != 0 ]]; then
  printf 'Base de destino não está vazia. Nenhuma alteração realizada.\n' >&2
  exit 73
fi
pg_restore --exit-on-error --single-transaction --no-owner --no-password --dbname="$PGDATABASE" "$archive"
# Checagem mínima do esquema crítico, não substitui homologação operacional.
required=$(psql --no-psqlrc --no-password --tuples-only --no-align --set=ON_ERROR_STOP=1   --command="SELECT count(*) FROM information_schema.tables
    WHERE table_schema='public'
      AND table_name IN ('tenant','company','food_table_session','food_print_job')")
if [[ "$required" != 4 ]]; then
  printf 'A restauração concluiu, mas o esquema esperado não foi encontrado. Interrompa a liberação.\n' >&2
  exit 65
fi
printf 'Restauração concluída na base isolada %s. Compare registros, permissões e fluxos antes de qualquer migração de tráfego.\n' "$PGDATABASE"
