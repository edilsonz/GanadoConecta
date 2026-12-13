#!/usr/bin/env bash
set -euo pipefail
base=${GANADOCONECTA_BASE:-/srv/ganadoconecta-publico}
dominio=${DOMINIO:?Define DOMINIO}
[[ "$base" == /srv/ganadoconecta-publico || "$base" == /srv/ganadoconecta-demo ]]
[[ "$dominio" =~ ^[a-z0-9][a-z0-9-]*\.duckdns\.org$ ]]
archivo=$base/secretos/duckdns-token
test -s "$archivo"

metadata=http://169.254.169.254/latest
token_imds=$(curl -fsS --max-time 5 -X PUT \
    -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' "$metadata/api/token")
ipv4=$(printf 'header = "X-aws-ec2-metadata-token: %s"\n' "$token_imds" \
    | curl -fsS --max-time 5 --config - "$metadata/meta-data/public-ipv4")
unset token_imds
[[ "$ipv4" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]

respuesta=$(curl -fsS --max-time 20 --get https://www.duckdns.org/update \
    --data-urlencode "domains=${dominio%.duckdns.org}" \
    --data-urlencode "token@$archivo" --data-urlencode "ip=$ipv4")
if [[ "$respuesta" != OK ]]; then
    echo 'DuckDNS rechazó la actualización. Revisa el token y el subdominio registrado.' >&2
    exit 1
fi
printf '%s apunta a IPv4 %s\n' "$dominio" "$ipv4"
