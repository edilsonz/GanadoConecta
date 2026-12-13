#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -ne 4 ]]; then
    echo "Uso: $0 ALIAS_SSH NOMBRE_COPIA|ultima DIRECTORIO_EXTERNO HUELLA_GPG" >&2
    exit 2
fi

host=$1
copia=$2
destino=$(cd -P -- "$3" && pwd)
huella=$4
base=${GANADOCONECTA_BASE:-/srv/ganadoconecta-publico}

[[ "$base" == /srv/ganadoconecta-publico || "$base" == /srv/ganadoconecta-demo ]]
[[ "$host" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]]
[[ "$copia" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$ ]]
[[ "$huella" =~ ^([a-fA-F0-9]{40}|[a-fA-F0-9]{64})$ ]]
if git -C "$destino" rev-parse --git-dir >/dev/null 2>&1; then
    echo 'El destino debe estar fuera de un repositorio Git.' >&2
    exit 2
fi
gpg --batch --no-tty --list-keys "$huella" >/dev/null

configuracion_ssh=()
if [[ -n "${GANADOCONECTA_SSH_CONFIG:-}" ]]; then configuracion_ssh=(-F "$GANADOCONECTA_SSH_CONFIG"); fi
ssh_estricto() {
    ssh "${configuracion_ssh[@]}" -T -o BatchMode=yes -o StrictHostKeyChecking=yes "$host" "$1"
}
if [[ "$copia" == ultima ]]; then
    copia=$(ssh_estricto "sudo -n sh -c '
        find $base/respaldos -mindepth 2 -maxdepth 2 -type f -name SHA256SUMS -printf \"%T@ %h\\n\" |
        sort -nr | head -n 1 | sed \"s|.*/||\"'")
    [[ "$copia" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$ ]]
fi

salida=$destino/$copia
if [[ -s "$salida/respaldo.tar.gpg" ]]; then
    printf 'La copia ya existe en %s\n' "$salida/respaldo.tar.gpg"
    exit 0
fi
mkdir -- "$salida"
parcial=$salida/respaldo.tar.gpg.part
limpiar() {
    if [[ -f "$parcial" ]]; then rm -f -- "$parcial"; fi
    if [[ ! -f "$salida/respaldo.tar.gpg" ]]; then rmdir -- "$salida"; fi
}
trap limpiar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# La copia existente fue generada por operar.sh. Solo se lee y se transmite por SSH.
ssh_estricto \
    "sudo -n sh -c 'set -e
    cd $base/respaldos/$copia
    sha256sum --check --strict SHA256SUMS >/dev/null
    set -- SHA256SUMS postgres.dump fotos.tar.gz
    if test -f versiones.txt; then set -- \"\$@\" versiones.txt; fi
    tar -cf - \"\$@\"'" \
    | gpg --batch --no-tty --trust-model always --recipient "$huella" --encrypt --output "$parcial"

test -s "$parcial"
mv -- "$parcial" "$salida/respaldo.tar.gpg"
printf 'Copia cifrada guardada en %s\n' "$salida/respaldo.tar.gpg"
