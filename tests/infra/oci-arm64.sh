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
comprobacion='migraciones Flyway V1–V28'
test "$(psql -c 'SELECT count(*) FROM flyway_schema_history WHERE NOT success')" = 0
test "$(psql -c "SELECT count(DISTINCT version) FROM flyway_schema_history WHERE success AND version IN (SELECT generate_series(1,28)::text)")" = 28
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

comprobacion='exportaciones PDF y XLSX desde la imagen de backend'
python3 - "$docker_tmp/secretos/tls-fullchain.pem" <<'PY'
import datetime
import http.cookiejar
import io
import json
import secrets
import ssl
import sys
import urllib.request
import uuid
import xml.etree.ElementTree as ET
import zipfile

origen = "https://127.0.0.1:18446"
cliente = urllib.request.build_opener(
    urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=sys.argv[1])),
    urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
)

def solicitud(ruta, datos=None, sesion=None, esperado=200):
    headers = {"Authorization": "Bearer " + sesion} if sesion else {}
    cuerpo = None
    if datos is not None:
        csrf = json.loads(solicitud("/api/v1/auth/csrf"))
        headers.update({
            "Origin": origen,
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": csrf["token"],
        })
        cuerpo = json.dumps(datos).encode()
    peticion = urllib.request.Request(origen + ruta, data=cuerpo, headers=headers)
    with cliente.open(peticion, timeout=20) as respuesta:
        assert respuesta.status == esperado, ruta
        return respuesta.read()

cuenta = {"correo": "emp-" + uuid.uuid4().hex + "@example.invalid", "contrasena": secrets.token_urlsafe(24)}
solicitud("/api/v1/auth/registro", cuenta, esperado=201)
sesion = json.loads(solicitud("/api/v1/auth/login", cuenta))["accessToken"]
ganaderia = str(uuid.uuid4())
solicitud("/api/v1/ganaderias", {"id": ganaderia, "nombre": "Validacion sintetica ARM64"}, sesion, 201)
hoy = datetime.date.today().isoformat()
exportaciones = f"/api/v1/ganaderias/{ganaderia}/reportes/exportaciones"
periodo = f"?desde={hoy}&hasta={hoy}"
assert solicitud(exportaciones + "/pdf" + periodo, sesion=sesion).startswith(b"%PDF-")
with zipfile.ZipFile(io.BytesIO(solicitud(exportaciones + "/xlsx" + periodo, sesion=sesion))) as libro:
    assert libro.testzip() is None
    assert len(ET.fromstring(libro.read("xl/workbook.xml")).findall(".//{*}sheet")) == 7
    assert b'name="Normal"' in libro.read("xl/styles.xml")
PY

printf '%s\n' 'ARM64: HTTPS, PWA, Flyway, Redis y exportaciones PDF y XLSX verificados.'
