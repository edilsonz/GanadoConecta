#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
    echo "Uso: $0 DIRECTORIO_PERSISTENTE CERTIFICADO_PEM" >&2
    exit 2
fi

datos=$1
certificado=$2
proyecto=${datos%/}
proyecto=${proyecto##*/}
[[ "$proyecto" == ganadoconecta-publico || "$proyecto" == ganadoconecta-demo ]]
docker_root=$(docker info --format '{{.DockerRootDir}}')
ram=$(awk '/^MemAvailable:/ {print int($2/1024); exit}' /proc/meminfo)
disco=$(df -P -- "$docker_root" "$datos" | awk 'NR>1 {gsub("%", "", $5); if ($5>max) max=$5} END {print max+0}')
read -r carga1 carga5 carga15 resto </proc/loadavg
printf 'RAM disponible=%s MiB | disco máximo=%s%% | carga 1/5/15 min=%s/%s/%s\n' \
    "$ram" "$disco" "$carga1" "$carga5" "$carga15"

estado=0
if (( ram < 192 )); then
    echo 'Alerta: memoria disponible por debajo de 192 MiB.' >&2
    estado=1
fi
if (( disco >= 80 )); then
    echo 'Alerta: almacenamiento en 80 % o más.' >&2
    estado=1
fi
if ! openssl x509 -in "$certificado" -checkend 1209600 -noout >/dev/null 2>&1; then
    echo 'Alerta: certificado ilegible o a menos de 14 días de vencer.' >&2
    estado=1
fi

ultima=$(find "$datos/respaldos" -mindepth 2 -maxdepth 2 -type f -name SHA256SUMS \
    -printf '%T@\n' 2>/dev/null | sort -nr | sed -n '1p') || ultima=
if [[ -z "$ultima" ]]; then
    echo 'Alerta: falta un respaldo local con manifiesto.' >&2
    estado=1
else
    edad=$(( ($(date +%s) - ${ultima%%.*}) / 3600 ))
    printf 'Antigüedad del último manifiesto local: %s horas\n' "$edad"
    if (( edad >= 26 )); then
        echo 'Alerta: el último manifiesto tiene 26 horas o más.' >&2
        estado=1
    fi
fi

servicios=$(docker ps --filter "label=com.docker.compose.project=$proyecto" \
    --format '{{.Label "com.docker.compose.service"}} {{.Status}}')
for servicio in frontend backend postgres redis; do
    if ! grep -Eq "^$servicio .+[(]healthy[)]$" <<<"$servicios"; then
        printf 'Alerta: %s sin sonda saludable.\n' "$servicio" >&2
        estado=1
    fi
    contenedor=$(docker ps -aq --filter "label=com.docker.compose.project=$proyecto" \
        --filter "label=com.docker.compose.service=$servicio" | sed -n '1p')
    if [[ -n "$contenedor" ]]; then
        printf '%s reinicios: %s\n' "$servicio" "$(docker inspect --format '{{.RestartCount}}' "$contenedor")"
    fi
done
exit "$estado"
