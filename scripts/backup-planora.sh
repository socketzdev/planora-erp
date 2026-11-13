#!/usr/bin/env bash
# Backup não destrutivo; credenciais somente em PG* e nunca em argumentos/logs.
set -euo pipefail
umask 077

if (( $# != 1 )) || [[ -z "${PGDATABASE:-}" || -z "${PGUSER:-}" ]]; then
  printf 'Uso: PGHOST=... PGUSER=... PGDATABASE=... ./scripts/backup-planora.sh DIRETORIO/ARQUIVO.dump\n' >&2
  exit 64
fi
for command in pg_dump pg_restore sha256sum mktemp ln; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Comando necessário ausente: %s\n' "$command" >&2
    exit 69
  fi
done
target=$1
dir=$(dirname -- "$target")
name=$(basename -- "$target")
if [[ ! -d "$dir" || "$name" == '.' || "$name" == '..' || -e "$target" || -L "$target" || -e "$target.sha256" || -L "$target.sha256" ]]; then
  printf 'Destino inválido ou já existente. Crie um diretório seguro e escolha nome novo.\n' >&2
  exit 73
fi
dir=$(cd -- "$dir" && pwd -P)
target="$dir/$name"
temp=$(mktemp -- "$dir/.planora-backup.XXXXXXXX")
sumtemp=''
cleanup(){
  [[ -z "${temp:-}" ]] || rm -f -- "$temp"
  [[ -z "${sumtemp:-}" ]] || rm -f -- "$sumtemp"
}
trap cleanup EXIT
pg_dump --format=custom --file="$temp" --no-password
if [[ ! -s "$temp" ]] || ! pg_restore --list "$temp" >/dev/null; then
  printf 'O arquivo de backup está vazio ou inválido.\n' >&2
  exit 65
fi
# ln falha se outro processo tiver criado o nome, sem sobrescrever backup.
ln -- "$temp" "$target"
rm -f -- "$temp"
temp=''
sumtemp=$(mktemp -- "$dir/.planora-sha256.XXXXXXXX")
(cd -- "$dir" && sha256sum -- "$name") > "$sumtemp"
ln -- "$sumtemp" "$target.sha256"
rm -f -- "$sumtemp"
sumtemp=''
printf 'Backup criado e sumário SHA-256 validável: %s\n' "$target"
printf 'ATENÇÃO: o arquivo contém dados e credenciais de autenticação sensíveis; proteger, criptografar e copiar para armazenamento externo.\n'
