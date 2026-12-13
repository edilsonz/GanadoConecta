#!/usr/bin/env bash
set -euo pipefail
umask 077

cd "$(dirname "$0")/../.."
plataforma=${GC_SMOKE_PLATFORM:-linux/arm64}
case "$plataforma" in linux/amd64|linux/arm64) ;; *) echo 'Plataforma de prueba no admitida' >&2; exit 2 ;; esac
if [[ -n ${GC_SMOKE_DIR:-} ]]; then
    tmp=$(mktemp -d "${GC_SMOKE_DIR%/}/oci.XXXXXX")
else
    tmp=$(mktemp -d)
fi
docker_tmp=$tmp
if command -v cygpath >/dev/null; then
    # Docker Desktop necesita la ruta Windows. Las rutas de los comandos internos son Linux.
    docker_tmp=$(cygpath -am "$tmp")
    export MSYS2_ARG_CONV_EXCL='*'
fi
project="gc-${plataforma#linux/}-smoke-${GITHUB_RUN_ID:-$$}-${GITHUB_RUN_ATTEMPT:-1}"
proyecto_origen=$project
etiqueta=${GC_SMOKE_TAG_PRECONSTRUIDO:-$project}
[[ "$etiqueta" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$ ]]
mkdir "$tmp/secretos" "$tmp/respaldos"
# El proceso de respaldo usa UID 10001. El directorio padre del ensayo sigue siendo privado.
chmod 1777 "$tmp/respaldos"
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

unset RELEASE_TAG DATA_TAG POSTGRES_NOBLE_TAG IA_ACTIVA COMPOSE_PROFILES PUBLIC_ORIGIN PUBLIC_BIND HTTPS_PORT PROD_SECRETS_DIR PROD_BACKUP_DIR
cat >"$tmp/test.env" <<EOF
PUBLIC_ORIGIN=https://127.0.0.1:18446
PUBLIC_BIND=127.0.0.1
HTTPS_PORT=18446
PROD_SECRETS_DIR=$docker_tmp/secretos
PROD_BACKUP_DIR=$docker_tmp/respaldos
RELEASE_TAG=$etiqueta
DATA_TAG=$etiqueta
POSTGRES_NOBLE_TAG=$etiqueta
IA_ACTIVA=false
EOF

if [[ -n ${GC_SMOKE_IPAM_PREFIX:-} ]]; then
    [[ "$GC_SMOKE_IPAM_PREFIX" =~ ^10\.([0-9]{1,3})\.([0-9]{1,3})$ ]]
    for octeto in "${BASH_REMATCH[@]:1}"; do (( 10#$octeto <= 255 )); done
    printf 'networks:\n' >"$tmp/redes.yaml"
    octavo=16
    for red in entrada web datos inferencia descarga_modelos; do
        printf '  %s:\n    ipam:\n      config: [{subnet: %s.%s/28}]\n' \
            "$red" "$GC_SMOKE_IPAM_PREFIX" "$octavo" >>"$tmp/redes.yaml"
        octavo=$((octavo + 16))
    done
fi

archivos_compose=("$PWD/infra/produccion/compose.yaml")
if [[ "$plataforma" = linux/arm64 ]]; then archivos_compose+=("$PWD/infra/produccion/compose.oci-arm64.yaml"); fi
if [[ -f "$tmp/redes.yaml" ]]; then archivos_compose+=("$docker_tmp/redes.yaml"); fi
separador=:
raiz_docker=$PWD
if command -v cygpath >/dev/null; then
    separador=';'
    raiz_docker=$(cygpath -am "$PWD")
    for i in "${!archivos_compose[@]}"; do archivos_compose[$i]=$(cygpath -am "${archivos_compose[$i]}"); done
fi
dc() {
    local archivo opciones=()
    for archivo in "${archivos_compose[@]}"; do opciones+=(-f "$archivo"); done
    DOCKER_DEFAULT_PLATFORM="$plataforma" docker compose --env-file "$docker_tmp/test.env" -p "$project" "${opciones[@]}" "$@"
}
operar() {
    local conjunto
    conjunto=$(IFS=$separador; printf '%s' "${archivos_compose[*]}")
    COMPOSE_PATH_SEPARATOR="$separador" COMPOSE_FILE="$conjunto" DOCKER_DEFAULT_PLATFORM="$plataforma" \
        bash infra/produccion/operar.sh "$docker_tmp/test.env" "$project" "$@"
}
terminar() {
    estado=$?
    if (( estado != 0 )); then
        printf 'Falló la comprobación OCI %s: %s\n' "$plataforma" "$comprobacion" >&2
        dc ps --all >&2 || true
    fi
    if (( estado != 0 )) || [[ "${GC_SMOKE_KEEP:-0}" != 1 ]]; then
        dc stop >/dev/null 2>&1 || true
    fi
    exit "$estado"
}
comprobacion='configuración, compilación y arranque'
trap terminar EXIT

dc --profile ia --profile operacion config --quiet
if [[ -z ${GC_SMOKE_TAG_PRECONSTRUIDO:-} ]]; then
    dc build frontend backend postgres redis
else
    for servicio in frontend backend postgres redis; do
        imagen=$servicio
        if [[ "$servicio" = postgres ]]; then imagen=postgres-noble; fi
        test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "ganadoconecta/$imagen:$etiqueta")" = "$plataforma"
    done
fi
dc up -d --wait --wait-timeout 420 --no-build --pull never postgres redis backend frontend

for servicio in frontend backend postgres redis; do
    comprobacion="arquitectura de $servicio"
    imagen=$(docker inspect --format '{{.Image}}' "$(dc ps -q "$servicio")")
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$imagen")" = "$plataforma"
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
comprobacion='cabeceras de seguridad y rutas internas'
cabeceras() { dc exec -T frontend curl --silent --show-error --max-time 10 --dump-header - -o /dev/null \
    --cacert /run/secrets/tls_cert "https://127.0.0.1/$1"; }
grep -qi '^Content-Security-Policy:.*script-src.*accounts.google.com/gsi/client.*frame-ancestors' <<<"$(cabeceras '')"
grep -qi '^Permissions-Policy: camera=(self)' <<<"$(cabeceras 'sw.js')"
grep -qi '^Cross-Origin-Opener-Policy: same-origin-allow-popups' <<<"$(cabeceras '')"
for ruta in actuator/health interno/health v3/api-docs swagger-ui.html; do
    grep -Eq '^HTTP/[0-9.]+ 404 ' <<<"$(cabeceras "$ruta")"
done

psql() { dc exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U postgres -d ganadoconecta "$@"; }
comprobacion='migraciones Flyway V1–V28'
test "$(psql -c 'SELECT count(*) FROM flyway_schema_history WHERE NOT success')" = 0
test "$(psql -c "SELECT count(DISTINCT version) FROM flyway_schema_history WHERE success AND version IN (SELECT generate_series(1,28)::text)")" = 28
comprobacion='rol PostgreSQL sin privilegio de superusuario'
dc exec -T postgres sh -ec 'grep -qx "VERSION_CODENAME=noble" /etc/os-release
    dpkg --compare-versions "$(dpkg-query -W -f="\${Version}" libxml2)" ge "2.9.14+dfsg-1.3ubuntu3.8"
    grep -qx noble17 "$PGDATA/.ganadoconecta-noble17"
    dpkg-query -W postgresql-17 libc6 libicu74 libxml2'
test "$(psql -c "SELECT rolsuper FROM pg_roles WHERE rolname='ganadoconecta_app'")" = f
test "$(psql -c "SELECT NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication) AND rolpassword LIKE 'SCRAM-SHA-256%' FROM pg_authid WHERE rolname='ganadoconecta_app'")" = t
test "$(psql -c "SELECT count(*) FROM pg_hba_file_rules WHERE type LIKE 'host%' AND (auth_method <> 'scram-sha-256' OR error IS NOT NULL)")" = 0
for servicio in postgres redis backend; do
    test "$(docker inspect --format '{{len .HostConfig.PortBindings}}' "$(dc ps -q "$servicio")")" = 0
done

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
cliente_exportaciones() {
    if [[ -n ${GC_SMOKE_IMAGEN_CLIENTE:-} ]]; then
        # Ejecuta la prueba dentro del namespace de Nginx cuando el host intercepta TLS.
        docker run --rm -i --pull never --memory 160m --network "container:$(dc ps -q frontend)" \
            --mount "type=bind,source=$docker_tmp/secretos/tls-fullchain.pem,target=/ssl-ensayo.pem,readonly" \
            --entrypoint python "$GC_SMOKE_IMAGEN_CLIENTE" - /ssl-ensayo.pem https://127.0.0.1
    else
        python3 - "$docker_tmp/secretos/tls-fullchain.pem" https://127.0.0.1:18446
    fi
}
cliente_exportaciones <<'PY'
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
destino = sys.argv[2]
cliente = urllib.request.build_opener(
    urllib.request.ProxyHandler({}),
    urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=sys.argv[1])),
    urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
)

def solicitud(ruta, datos=None, sesion=None, esperado=200):
    headers = {"Authorization": "Bearer " + sesion} if sesion else {}
    headers["Host"] = "127.0.0.1:18446"
    cuerpo = None
    if datos is not None:
        csrf = json.loads(solicitud("/api/v1/auth/csrf"))
        headers.update({
            "Origin": origen,
            "Content-Type": "application/json",
            "X-CSRF-TOKEN": csrf["token"],
        })
        cuerpo = json.dumps(datos).encode()
    peticion = urllib.request.Request(destino + ruta, data=cuerpo, headers=headers)
    with cliente.open(peticion, timeout=20) as respuesta:
        assert respuesta.status == esperado, ruta
        return respuesta.read()

cuenta = {"correo": "emp-" + uuid.uuid4().hex + "@example.invalid", "contrasena": secrets.token_urlsafe(24)}
solicitud("/api/v1/auth/registro", cuenta, esperado=201)
sesion = json.loads(solicitud("/api/v1/auth/login", cuenta))["accessToken"]
ganaderia = str(uuid.uuid4())
solicitud("/api/v1/ganaderias", {"id": ganaderia, "nombre": "Validacion sintetica OCI"}, sesion, 201)
hoy = datetime.date.today().isoformat()
exportaciones = f"/api/v1/ganaderias/{ganaderia}/reportes/exportaciones"
periodo = f"?desde={hoy}&hasta={hoy}"
assert solicitud(exportaciones + "/pdf" + periodo, sesion=sesion).startswith(b"%PDF-")
with zipfile.ZipFile(io.BytesIO(solicitud(exportaciones + "/xlsx" + periodo, sesion=sesion))) as libro:
    assert libro.testzip() is None
    assert len(ET.fromstring(libro.read("xl/workbook.xml")).findall(".//{*}sheet")) == 7
    assert b'name="Normal"' in libro.read("xl/styles.xml")
PY

if [[ "${GC_SMOKE_RESTAURACION:-0}" = 1 ]]; then
    comprobacion='rechazo de un cluster sin marcador Noble'
    docker run --rm --pull never --network none --tmpfs /ensayo \
        --mount "type=bind,src=$raiz_docker/infra/produccion/proteger-postgres-noble.sh,dst=/proteccion.sh,readonly" \
        --entrypoint /bin/sh "ganadoconecta/postgres-noble:$etiqueta" -ec '
        printf "17\n" > /ensayo/PG_VERSION
        estado=0
        PGDATA=/ensayo sh /proteccion.sh true || estado=$?
        test "$estado" = 2'
    comprobacion='datos representativos y restauración aislada'
    mkdir "$tmp/evidencia-recuperacion"
    fixture() {
        docker run --rm --network "container:$(dc ps -q frontend)" --memory 192m \
            --mount "type=bind,source=$raiz_docker/tests/e2e,target=/ensayo/tests/e2e,readonly" \
            --mount "type=bind,source=$docker_tmp/secretos/tls-fullchain.pem,target=/tls.pem,readonly" \
            --mount "type=bind,source=$docker_tmp/evidencia-recuperacion,target=/ensayo/.cache/etapa7/restauracion-api" \
            --workdir /ensayo -e GC_DEMO_BASE=ganadoconecta_etapa7_oci -e NODE_EXTRA_CA_CERTS=/tls.pem \
            node:22.19.0-bookworm-slim node /ensayo/tests/e2e/demostracion-integral.mjs "$@"
    }
    fixture --solo-cuentas
    psql <<'SQL'
INSERT INTO identidad.permiso_administracion(usuario_id,habilitado)
SELECT id,true FROM identidad.usuario WHERE email_normalizado='integral-admin@example.invalid';
INSERT INTO identidad.permiso_moderacion(usuario_id,habilitado)
SELECT id,true FROM identidad.usuario WHERE email_normalizado='integral-moderador@example.invalid';
SQL
    fixture --ampliar
    recuentos() {
        psql -c 'SELECT json_build_array(
          (SELECT count(*) FROM flyway_schema_history WHERE success),
          (SELECT count(*) FROM ganado.animal),
          (SELECT count(*) FROM ganado.operacion_confirmada),
          (SELECT count(*) FROM ganado.medicion_peso),
          (SELECT count(*) FROM identidad.membresia),
          (SELECT count(*) FROM sanidad.evento_sanitario),
          (SELECT count(*) FROM reproduccion.evento_reproductivo),
          (SELECT count(*) FROM catalogo.anuncio))'
    }
    antes=$(recuentos)
    operar guardar representativo
    dc stop
    project="$proyecto_origen-restauracion"
    operar recuperar representativo CONFIRMO_DESTINO_AISLADO
    test "$(recuentos)" = "$antes"
    dc up -d --wait --wait-timeout 420 --no-build --pull never postgres redis backend frontend
    fixture --consultar-restauracion
    if [[ -n "${GC_SMOKE_RESULTADOS:-}" ]]; then
        mkdir -p "$GC_SMOKE_RESULTADOS"
        cp "$tmp/evidencia-recuperacion/despues.json" "$GC_SMOKE_RESULTADOS/restauracion-api.json"
        printf '%s\n' "$antes" >"$GC_SMOKE_RESULTADOS/recuentos-restaurados.json"
    fi
fi

printf '%s\n' "$plataforma: HTTPS, PWA, Flyway, Redis y exportaciones PDF y XLSX verificados."
if [[ "${GC_SMOKE_KEEP:-0}" = 1 ]]; then
    printf 'Proyecto aislado: %s\nArchivo de entorno: %s\n' "$project" "$docker_tmp/test.env"
    if [[ -f "$tmp/redes.yaml" ]]; then printf 'Compose de redes aisladas: %s\n' "$docker_tmp/redes.yaml"; fi
fi
