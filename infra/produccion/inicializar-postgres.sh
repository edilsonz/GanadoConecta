#!/bin/sh
# Ejecutado por la imagen oficial exclusivamente al inicializar un volumen nuevo.
(
    set -eu
    clave=$(cat /run/secrets/db_app)
    case "$clave" in ''|*[!A-Za-z0-9_-]*) exit 1 ;; esac
    test "${#clave}" -ge 32
    psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE ganadoconecta_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$clave';
ALTER DATABASE ganadoconecta OWNER TO ganadoconecta_app;
REVOKE CONNECT ON DATABASE ganadoconecta FROM PUBLIC;
SQL
    if grep -qx 'VERSION_CODENAME=noble' /etc/os-release; then
        printf '%s\n' noble17 > "$PGDATA/.ganadoconecta-noble17"
    fi
)
