#!/usr/bin/env bash
set -euo pipefail
umask 077

cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
docker_tmp=$tmp
if command -v cygpath >/dev/null; then
    # Docker Desktop necesita la ruta Windows. Las rutas de los comandos internos son Linux.
    docker_tmp=$(cygpath -am "$tmp")
    export MSYS2_ARG_CONV_EXCL='*'
fi
project="gc-arm64-smoke-${GITHUB_RUN_ID:-$$}-${GITHUB_RUN_ATTEMPT:-1}"
mkdir "$tmp/secretos" "$tmp/respaldos"
for nombre in db-admin db-app redis ia; do
    clave=$(openssl rand -hex 32)
    printf '%s' "$clave" >"$tmp/secretos/$nombre.txt"
    unset clave
done
openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$docker_tmp/secretos/jwt-private.pem"
openssl pkey -in "$docker_tmp/secretos/jwt-private.pem" -pubout -out "$docker_tmp/secretos/jwt-public.pem"
openssl req -x509 -newkey rsa:2048 -noenc -days 1 -subj /CN=127.0.0.1 \
    -addext 'subjectAltName=IP:127.0.0.1' -keyout "$docker_tmp/secretos/tls-private.pem" \
    -out "$docker_tmp/secretos/tls-fullchain.pem" >/dev/null 2>&1
chmod 0444 "$tmp/secretos/"*.txt "$tmp/secretos/"jwt-*.pem

unset RELEASE_TAG DATA_TAG IA_ACTIVA COMPOSE_PROFILES PUBLIC_ORIGIN PUBLIC_BIND HTTPS_PORT PROD_SECRETS_DIR PROD_BACKUP_DIR
cat >"$tmp/test.env" <<EOF
PUBLIC_ORIGIN=https://127.0.0.1:18446
PUBLIC_BIND=127.0.0.1
HTTPS_PORT=18446
PROD_SECRETS_DIR=$docker_tmp/secretos
PROD_BACKUP_DIR=$docker_tmp/respaldos
RELEASE_TAG=$project
DATA_TAG=$project
IA_ACTIVA=false
EOF

dc() {
    docker compose --env-file "$docker_tmp/test.env" -p "$project" \
        -f infra/produccion/compose.yaml -f infra/produccion/compose.oci-arm64.yaml "$@"
}
terminar() {
    estado=$?
    if (( estado != 0 )); then
        printf 'Falló la comprobación ARM64: %s\n' "$comprobacion" >&2
        dc ps --all >&2 || true
    fi
    dc stop >/dev/null 2>&1 || true
    exit "$estado"
}
comprobacion='configuración, compilación y arranque'
trap terminar EXIT

dc --profile ia --profile operacion config --quiet
dc build frontend backend postgres redis
dc up -d --wait --wait-timeout 420 --no-build --pull never postgres redis backend frontend

for servicio in frontend backend postgres redis; do
    comprobacion="arquitectura de $servicio"
    imagen=$(docker inspect --format '{{.Image}}' "$(dc ps -q "$servicio")")
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$imagen")" = linux/arm64
done
comprobacion='servicios activos sin IA'
activos=$(dc ps --status running --services | sort)
test "$activos" = $'backend\nfrontend\npostgres\nredis'

https() { dc exec -T frontend curl --fail --silent --show-error --max-time 10 \
    --cacert /run/secrets/tls_cert "https://127.0.0.1/$1"; }
comprobacion='salud HTTP de Spring Boot a través de HTTPS'
salud=$(https api/health)
grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"' <<<"$salud"
comprobacion='manifest PWA servido por HTTPS'
manifest=$(https manifest.webmanifest)
grep -Eq '"name"[[:space:]]*:[[:space:]]*"GanadoConecta"' <<<"$manifest"
comprobacion='Service Worker generado y servido por HTTPS'
worker=$(https sw.js)
grep -Fq precacheAndRoute <<<"$worker"

psql() { dc exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U postgres -d ganadoconecta "$@"; }
comprobacion='migraciones Flyway V1–V25'
test "$(psql -c 'SELECT count(*) FROM flyway_schema_history WHERE NOT success')" = 0
test "$(psql -c "SELECT count(DISTINCT version) FROM flyway_schema_history WHERE success AND version IN (SELECT generate_series(1,25)::text)")" = 25
comprobacion='rol PostgreSQL sin privilegio de superusuario'
test "$(psql -c "SELECT rolsuper FROM pg_roles WHERE rolname='ganadoconecta_app'")" = f

comprobacion='conexión autenticada a Redis'
test "$(dc exec -T redis sh -ec 'REDISCLI_AUTH=$(cat /run/secrets/redis_password) redis-cli ping')" = PONG
comprobacion='escritura de la API pública en la caché Redis'
keys=
for intento in {1..6}; do
    https api/v1/catalogo >/dev/null
    keys=$(dc exec -T redis sh -ec 'REDISCLI_AUTH=$(cat /run/secrets/redis_password) redis-cli --scan --pattern "gc:catalogo:publico:v2:*"')
    if [[ -n "$keys" ]]; then break; fi
    # El adaptador espera dos segundos tras un fallo de conexión.
    sleep 2
done
test -n "$keys"

printf '%s\n' 'ARM64: HTTPS, PWA, Flyway y caché Redis autenticada verificados.'
