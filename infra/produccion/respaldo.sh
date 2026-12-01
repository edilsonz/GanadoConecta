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

case "$modo" in
    guardar)
        test ! -e "$destino"
        temporal=$(mktemp -d "/respaldos/.${nombre}.XXXXXX")
        pg_dump --format=custom --no-owner --no-privileges --file "$temporal/postgres.dump"
        tar -C /datos/fotos -czf "$temporal/fotos.tar.gz" .
        (cd "$temporal" && sha256sum postgres.dump fotos.tar.gz > SHA256SUMS)
        mv -T "$temporal" "$destino"
        printf 'Respaldo completado: %s\n' "$nombre"
        ;;
    recuperar)
        test "${3:-}" = CONFIRMO_DESTINO_AISLADO
        test -d "$destino"
        (cd "$destino" && sha256sum --check --strict SHA256SUMS)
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
