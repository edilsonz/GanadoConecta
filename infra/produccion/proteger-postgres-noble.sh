#!/bin/sh
set -eu

if ! grep -qx 'VERSION_CODENAME=noble' /etc/os-release; then
    echo 'La publicación requiere la imagen PostgreSQL Noble.' >&2
    exit 2
fi
if ! dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libxml2)" ge '2.9.14+dfsg-1.3ubuntu3.8'; then
    echo 'La imagen PostgreSQL Noble requiere libxml2 corregido.' >&2
    exit 2
fi

marcador="$PGDATA/.ganadoconecta-noble17"
if [ -f "$marcador" ] && grep -qx 'noble17' "$marcador" &&
    [ -f "$PGDATA/PG_VERSION" ] && grep -qx '17' "$PGDATA/PG_VERSION"; then
    exec docker-entrypoint.sh "$@"
fi
contenido=$(find "$PGDATA" -mindepth 1 -maxdepth 1 -print -quit)
if [ -z "$contenido" ]; then
    exec docker-entrypoint.sh "$@"
fi
echo 'Volumen sin inicialización Noble 17 válida. Usa un volumen nuevo y una restauración lógica.' >&2
exit 2
