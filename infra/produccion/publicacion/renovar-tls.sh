#!/usr/bin/env bash
set -euo pipefail
umask 077

base=${GANADOCONECTA_BASE:-/srv/ganadoconecta-publico}
[[ "$base" == /srv/ganadoconecta-publico || "$base" == /srv/ganadoconecta-demo ]]
proyecto=${base##*/}
dominio=${DOMINIO:?Define DOMINIO}
repo=${GANADOCONECTA_REPO:?Define GANADOCONECTA_REPO}
[[ "$dominio" =~ ^[a-z0-9][a-z0-9-]*\.duckdns\.org$ ]]
secreto=$base/secretos
lego_dir=$base/acme
actual_cert=$secreto/tls-fullchain.pem
actual_clave=$secreto/tls-private.pem
nuevo_cert=$lego_dir/certificates/$dominio.crt
nueva_clave=$lego_dir/certificates/$dominio.key
test -s "$actual_cert"
test -s "$actual_clave"
grep -Fxq "PUBLIC_ORIGIN=https://$dominio" "$base/produccion.env"

exec 8>"$base/renovacion-tls.lock"
flock -x 8
if [[ "$proyecto" == ganadoconecta-demo ]] &&
    grep -Fxq 'PUBLIC_BIND=0.0.0.0' "$base/produccion.env"; then
    nft get element inet ganadoconecta_demo_academica ventana '{ 443 }' >/dev/null
fi
export DUCKDNS_TOKEN_FILE="$secreto/duckdns-token"
contacto=()
if [[ -n "${ACME_EMAIL:-}" ]]; then contacto=(--email "$ACME_EMAIL"); fi
lego run --path "$lego_dir" --dns duckdns "${contacto[@]}" \
    --domains "$dominio" --accept-tos --renew-days 30

# Reconciliar también si una emisión anterior se guardó pero Nginx no se pudo recrear.
if cmp -s "$nuevo_cert" "$actual_cert" && cmp -s "$nueva_clave" "$actual_clave"; then
    exit 0
fi
openssl verify -purpose sslserver -verify_hostname "$dominio" -untrusted "$nuevo_cert" "$nuevo_cert"
openssl x509 -in "$nuevo_cert" -noout -ext subjectAltName | tr ',' '\n' |
    awk -v nombre="DNS:$dominio" '$1 == nombre { hallado=1 } END { exit !hallado }'
openssl x509 -in "$nuevo_cert" -checkend 604800 -noout >/dev/null
cert_pub=$(openssl x509 -in "$nuevo_cert" -noout -pubkey)
clave_pub=$(openssl pkey -in "$nueva_clave" -pubout)
if [[ "$cert_pub" != "$clave_pub" ]]; then
    echo 'La clave privada no corresponde al certificado renovado.' >&2
    exit 1
fi

temporal=$(mktemp -d "$secreto/.tls.XXXXXX")
limpiar() {
    rm -f -- "$temporal/"{anterior.crt,anterior.key,nuevo.crt,nuevo.key}
    rmdir -- "$temporal"
}
trap limpiar EXIT

install -m 0644 "$actual_cert" "$temporal/anterior.crt"
install -m 0400 "$actual_clave" "$temporal/anterior.key"
install -m 0644 "$nuevo_cert" "$temporal/nuevo.crt"
install -m 0400 "$nueva_clave" "$temporal/nuevo.key"

dc() {
    local perfil=()
    if [[ "$proyecto" == ganadoconecta-demo ]] &&
        grep -Fxq 'DEMO_ACADEMICA=true' "$base/produccion.env"; then
        perfil=(-f "$repo/infra/produccion/compose.demo-academica.yaml")
    fi
    docker compose --env-file "$base/produccion.env" -p "$proyecto" \
        -f "$repo/infra/produccion/compose.yaml" -f "$repo/infra/produccion/compose.oci-arm64.yaml" "${perfil[@]}" "$@"
}
recrear_frontend() {
    dc up -d --wait --wait-timeout 120 --no-deps --force-recreate --no-build --pull never frontend
}
restaurar_par_anterior() {
    install -m 0644 "$temporal/anterior.crt" "$temporal/nuevo.crt" &&
        install -m 0400 "$temporal/anterior.key" "$temporal/nuevo.key" &&
        mv -f -- "$temporal/nuevo.crt" "$actual_cert" &&
        mv -f -- "$temporal/nuevo.key" "$actual_clave" &&
        recrear_frontend
}

dc config --quiet
revertir() {
    trap '' INT TERM
    echo 'Se recuperará el par anterior de TLS.' >&2
    if ! restaurar_par_anterior; then
        echo "El rollback falló. El directorio de recuperación se conserva en $temporal." >&2
        trap - EXIT
    fi
    exit "$1"
}
trap 'revertir 130' INT
trap 'revertir 143' TERM
if mv -f -- "$temporal/nuevo.crt" "$actual_cert" &&
    mv -f -- "$temporal/nuevo.key" "$actual_clave" &&
    recrear_frontend &&
    salud=$(curl --fail --silent --show-error --max-time 15 \
        --resolve "$dominio:443:127.0.0.1" "https://$dominio/api/health") &&
    grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"' <<<"$salud"; then
    echo 'Certificado aplicado y HTTPS verificado.'
    exit 0
fi

echo 'Falló la activación de TLS.' >&2
revertir 1
