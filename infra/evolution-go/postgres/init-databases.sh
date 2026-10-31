#!/bin/sh
# OmniFlow - cria os bancos exigidos pela Evolution Go no primeiro start do PostgreSQL.
# Roda uma única vez (docker-entrypoint-initdb.d só executa com o volume vazio).
set -eu

for db in "${EVOGO_AUTH_DB:-evogo_auth}" "${EVOGO_USERS_DB:-evogo_users}"; do
  exists=$(psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '$db'")
  if [ "$exists" != "1" ]; then
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE \"$db\""
    echo "Banco $db criado."
  fi
done
