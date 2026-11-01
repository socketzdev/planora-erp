#!/usr/bin/env bash
set -euo pipefail
name=planora-local-postgres
if podman container exists "$name"; then
  echo "O container $name já existe. Não será alterado." >&2
  exit 1
fi
podman run -d --name "$name" -e POSTGRES_PASSWORD=local_admin_only -p 127.0.0.1:55439:5432 docker.io/library/postgres:18.6 >/dev/null
for _ in $(seq 1 60); do
  if podman exec "$name" pg_isready -U postgres >/dev/null 2>&1; then
    podman exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres < "$(dirname "$0")/init-local.sql"
    echo 'Banco local criado. Consulte README.md para executar migração e testes.'
    exit 0
  fi
  sleep 1
done
echo 'PostgreSQL não ficou pronto; inspecione o container criado.' >&2
exit 1
