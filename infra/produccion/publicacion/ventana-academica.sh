#!/usr/bin/env bash
set -euo pipefail
umask 077

base=/srv/ganadoconecta-demo
repo=/opt/ganadoconecta-demo/infra/produccion
env=$base/produccion.env
dominio=ganadoconecta.duckdns.org
unidad=ganadoconecta-demo-cierre
tabla=ganadoconecta_demo_academica

[[ $EUID -eq 0 ]]
[[ ${1:-} == ensayar || ${1:-} == abrir || ${1:-} == cerrar ]]
grep -Fxq "PUBLIC_ORIGIN=https://$dominio" "$env"
grep -Fxq 'IA_ACTIVA=false' "$env"
exec 8>"$base/renovacion-tls.lock"
flock -x 8

dc() {
    docker compose --env-file "$env" -p ganadoconecta-demo \
        -f "$repo/compose.yaml" -f "$repo/compose.oci-arm64.yaml" -f "$repo/compose.demo-academica.yaml" "$@"
}
configurar_proxy() {
    local temporal
    temporal=$(mktemp "$base/.produccion-env.XXXXXX")
    sed -E '/^(PUBLIC_BIND|DEMO_ACADEMICA|DEMO_REINICIO_PROXY)=/d' "$env" >"$temporal"
    printf 'PUBLIC_BIND=%s\nDEMO_ACADEMICA=true\nDEMO_REINICIO_PROXY=%s\n' "$1" "$2" >>"$temporal"
    mv -f -- "$temporal" "$env"
}
recrear_proxy() {
    dc up -d --wait --wait-timeout 120 --no-deps --force-recreate --no-build --pull never frontend
}
verificar_proxy() {
    local -a curl_tls=(curl --silent --show-error --noproxy '*' --max-time 8 --resolve "$dominio:443:127.0.0.1")
    local salud registro
    salud=$("${curl_tls[@]}" --fail "https://$dominio/api/health") || return 1
    grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"' <<<"$salud" || return 1
    registro=$("${curl_tls[@]}" -X POST -o /dev/null -w '%{http_code}' "https://$dominio/api/v1/auth/registro") || return 1
    [[ $registro == 403 ]]
}
cerrar() {
    if nft list set inet "$tabla" ventana >/dev/null 2>&1; then
        nft flush set inet "$tabla" ventana
    fi
    if grep -Fxq 'PUBLIC_BIND=0.0.0.0' "$env"; then
        dc stop -t 5 frontend
    fi
    configurar_proxy 127.0.0.1 unless-stopped
    if ! recrear_proxy || ! verificar_proxy; then
        dc stop frontend
        echo 'Proxy detenido. La base de datos y los volúmenes se conservan.' >&2
        return 1
    fi
    echo 'La demostración solo es accesible por el túnel administrativo.'
}
armar_firewall() {
    local segundos=$1
    local interfaz
    interfaz=$(ip -o -4 route show default | awk '{for (i=1;i<NF;i++) if ($i=="dev") print $(i+1)}')
    [[ "$interfaz" =~ ^[A-Za-z0-9_][A-Za-z0-9_.:-]*$ ]]
    if nft list table inet "$tabla" >/dev/null 2>&1; then
        nft delete table inet "$tabla"
    fi
    # Filtrar antes del DNAT de Docker. El elemento caduca incluso si se retrasa systemd.
    nft -f - <<NFT
add table inet $tabla
add set inet $tabla ventana { type inet_service; flags timeout; }
add element inet $tabla ventana { 443 timeout ${segundos}s }
add chain inet $tabla entrada { type filter hook prerouting priority -110; policy accept; }
add rule inet $tabla entrada iifname "$interfaz" tcp dport 443 tcp dport @ventana accept
add rule inet $tabla entrada iifname "$interfaz" tcp dport 443 drop
NFT
    nft get element inet "$tabla" ventana '{ 443 }' >/dev/null
}
programar_cierre() {
    local limite=$1
    cat >"/etc/systemd/system/$unidad.service" <<'UNIT'
[Unit]
Description=Cerrar el acceso público de GanadoConecta
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/ganadoconecta-demo-ventana cerrar
UNIT
    cat >"/etc/systemd/system/$unidad.timer" <<UNIT
[Unit]
Description=Caducidad de la demostración pública de GanadoConecta

[Timer]
OnCalendar=$limite
Persistent=true
AccuracySec=1s

[Install]
WantedBy=timers.target
UNIT
    chmod 0644 "/etc/systemd/system/$unidad."{service,timer}
    systemd-analyze verify "/etc/systemd/system/$unidad."{service,timer}
    systemctl daemon-reload
    systemctl enable "$unidad.timer"
    systemctl restart "$unidad.timer"
    systemctl is-active --quiet "$unidad.timer"
}

case $1 in
    ensayar)
        [[ $# -eq 1 ]]
        grep -Fxq 'PUBLIC_BIND=127.0.0.1' "$env"
        dc config --quiet
        dc run --rm --no-deps frontend nginx -t
        cerrar
        ;;
    abrir)
        [[ $# -eq 2 && $2 =~ ^([1-9]|[1-6][0-9]|7[0-2])$ ]]
        grep -Fxq 'PUBLIC_BIND=127.0.0.1' "$env"
        grep -Fxq 'DEMO_ACADEMICA=true' "$env"
        vencimiento=$(date -u --date "+$2 hours" '+%s')
        limite=$(date -u --date "@$vencimiento" '+%F %T UTC')
        programar_cierre "$limite"
        segundos=$((vencimiento - $(date -u '+%s')))
        (( segundos > 0 ))
        armar_firewall "$segundos"
        # Un reinicio del host conserva cerrado el ingreso hasta intervención administrativa.
        configurar_proxy 0.0.0.0 no
        if ! recrear_proxy || ! verificar_proxy; then
            cerrar
            exit 1
        fi
        printf 'Caducidad del acceso en EC2: %s\n' "$limite"
        ;;
    cerrar)
        [[ $# -eq 1 ]]
        cerrar
        ;;
esac
