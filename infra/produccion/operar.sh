#!/bin/sh
set -eu

if [ "$#" -lt 4 ]; then
    echo 'Uso: operar.sh ARCHIVO_ENV PROYECTO guardar|recuperar|rollback NOMBRE [CONFIRMACION]' >&2
    exit 2
fi

env_file=$1
proyecto=$2
accion=$3
nombre=$4
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
test -f "$env_file"

dc() {
    if [ -z "${COMPOSE_FILE:-}" ]; then
        set -- -f "$base/compose.yaml" "$@"
    fi
    docker compose --env-file "$env_file" -p "$proyecto" "$@"
}

case "$accion" in
    guardar)
        # Con backend como único escritor, la pausa alinea PostgreSQL y fotografías.
        reiniciar=false
        if dc ps --status running --services | grep -qx backend; then reiniciar=true; fi
        al_salir() {
            if [ "$reiniciar" = true ]; then dc start backend; fi
        }
        trap al_salir EXIT
        trap 'exit 130' INT
        trap 'exit 143' TERM
        dc stop backend
        dc run --rm --no-deps respaldo guardar "$nombre"
        ;;
    recuperar)
        case "$proyecto" in *-restauracion|*-restauracion-*) ;; *) echo 'Usa un proyecto aislado con sufijo -restauracion' >&2; exit 2 ;; esac
        test "${5:-}" = CONFIRMO_DESTINO_AISLADO
        if dc ps --status running --services | grep -qx backend; then
            echo 'El backend del destino debe estar detenido' >&2
            exit 2
        fi
        dc up -d --wait postgres
        # Docker inicializa el volumen con los permisos del directorio de la imagen.
        dc run --rm --no-deps --entrypoint true backend
        dc run --rm --no-deps respaldo recuperar "$nombre" CONFIRMO_DESTINO_AISLADO
        ;;
    rollback)
        test "${5:-}" = CONFIRMO_ESQUEMA_COMPATIBLE
        case "$nombre" in ''|*[!A-Za-z0-9_.-]*) exit 2 ;; esac
        docker image inspect "ganadoconecta/backend:$nombre" "ganadoconecta/frontend:$nombre" >/dev/null
        export RELEASE_TAG=$nombre
        dc up -d --wait --no-deps --no-build --pull never backend frontend
        ;;
    *) echo 'Acción desconocida' >&2; exit 2 ;;
esac
