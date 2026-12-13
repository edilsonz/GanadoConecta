#!/bin/sh
set -eu
umask 077

modo=${1:-}
nombre=${2:-}
case "$nombre" in ''|[!a-zA-Z0-9]*|*[!a-zA-Z0-9_-]*) echo 'Nombre de respaldo inválido' >&2; exit 2 ;; esac
destino=/respaldos/$nombre
export PGHOST=postgres PGDATABASE=ganadoconecta PGUSER=ganadoconecta_app
PGPASSWORD=$(cat /run/secrets/db_app)
export PGPASSWORD

verificar_manifiesto() {
    metadatos=0
    if [ -f versiones.txt ]; then metadatos=1; fi
    # Antes de leer el dump, exige las sumas de todos los archivos que se restaurarán.
    awk -v metadatos="$metadatos" '
        {
            if (NF != 2 || length($1) != 64 || $1 !~ /^[0-9a-f]+$/) exit 1
            if ($2 == "postgres.dump") base++
            else if ($2 == "fotos.tar.gz") fotos++
            else if ($2 == "versiones.txt") version++
            else exit 1
        }
        END { if (base != 1 || fotos != 1 || version != metadatos) exit 1 }
    ' SHA256SUMS &&
        sha256sum --check --strict SHA256SUMS
}

case "$modo" in
    guardar)
        test ! -e "$destino"
        temporal=$(mktemp -d "/respaldos/.${nombre}.XXXXXX")
        pg_dump --format=custom --no-owner --no-privileges --file "$temporal/postgres.dump"
        tar -C /datos/fotos -czf "$temporal/fotos.tar.gz" .
        {
            printf 'formato=2\n'
            printf 'creado_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
            psql -XAt -v ON_ERROR_STOP=1 -c "SELECT 'postgresql=' || current_setting('server_version')"
            psql -XAt -v ON_ERROR_STOP=1 -c "SELECT 'flyway=' || string_agg(version, ',' ORDER BY installed_rank) FROM flyway_schema_history WHERE success AND version IS NOT NULL"
        } > "$temporal/versiones.txt"
        (cd "$temporal" && sha256sum postgres.dump fotos.tar.gz versiones.txt > SHA256SUMS)
        mv -T "$temporal" "$destino"
        printf 'Respaldo completado: %s\n' "$nombre"
        ;;
    recuperar)
        test "${3:-}" = CONFIRMO_DESTINO_AISLADO
        test -d "$destino"
        (cd "$destino" && verificar_manifiesto) || { echo 'El manifiesto del respaldo está incompleto o no coincide' >&2; exit 2; }
        esperado=$(psql --no-psqlrc -AXqt --set ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_namespace WHERE nspname NOT IN ('public', 'information_schema') AND nspname NOT LIKE 'pg_%'")
        objetos=$(psql --no-psqlrc -AXqt --set ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace")
        test "$esperado" = 0 && test "$objetos" = 0 || { echo 'La base de destino contiene objetos' >&2; exit 2; }
        test -z "$(find /datos/fotos -mindepth 1 -print -quit)" || { echo 'El destino de fotos contiene archivos' >&2; exit 2; }
        # Validar y extraer primero en un directorio separado. La aplicación debe seguir detenida.
        temporal=$(mktemp -d /datos/fotos/.recuperacion.XXXXXX)
        tar --extract --gzip --file "$destino/fotos.tar.gz" --directory "$temporal" --no-same-owner
        pg_restore --single-transaction --exit-on-error --no-owner --no-privileges --dbname "$PGDATABASE" "$destino/postgres.dump"
        find "$temporal" -mindepth 1 -maxdepth 1 -exec mv -t /datos/fotos -- {} +
        rmdir "$temporal"
        printf 'Restauración completada: %s\n' "$nombre"
        ;;
    *) echo 'Uso: respaldo.sh guardar|recuperar NOMBRE [CONFIRMO_DESTINO_AISLADO]' >&2; exit 2 ;;
esac
