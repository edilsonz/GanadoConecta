#!/usr/bin/env bash
set -euo pipefail

tag=$1
salida=$(realpath -m "$2")
mkdir -p "$salida"
temporal=$(mktemp -d)
trivy() {
    docker run --rm \
        --mount "type=bind,src=$temporal,dst=/entrada,readonly" \
        --mount "type=bind,src=$salida,dst=/salida" \
        --mount "type=volume,src=ganadoconecta-trivy-etapa7,dst=/root/.cache/trivy" \
        docker.io/aquasec/trivy:0.76.2 "$@"
}
for servicio in postgres frontend backend redis; do
    nombre=$servicio
    if [[ "$servicio" = postgres ]]; then nombre=postgres-noble; fi
    imagen="ganadoconecta/$nombre:$tag"
    id=$(docker image inspect "$imagen" --format '{{.Id}}')
    plataforma=$(docker image inspect "$imagen" --format '{{.Os}}/{{.Architecture}}')
    docker image save "$imagen" -o "$temporal/imagen.tar"
    python3 tests/infra/digest-oci.py "$temporal/imagen.tar" "$id" "$plataforma" >"$salida/$servicio-oci.json"
    trivy image --input /entrada/imagen.tar --scanners vuln,secret --format json | python3 -c '
import json, sys

informe = json.load(sys.stdin)
campos = ("RuleID", "Category", "Severity", "StartLine", "EndLine")
for resultado in informe.get("Results", []):
    if "Secrets" in resultado:
        resultado["Secrets"] = [{campo: hallazgo.get(campo) for campo in campos}
                                for hallazgo in resultado["Secrets"]]
json.dump(informe, sys.stdout, indent=2)
' >"$salida/$servicio-trivy.json"
    trivy image --input /entrada/imagen.tar --format cyclonedx \
        --output "/salida/$servicio-sbom.cdx.json"
done

python3 - "$salida" <<'PY'
import json
import pathlib
import sys

directorio = pathlib.Path(sys.argv[1])
bloqueos = []
for servicio in ("postgres", "frontend", "backend", "redis"):
    identidad = json.loads((directorio / f"{servicio}-oci.json").read_text())
    if not identidad.get("configuracion") or not identidad.get("manifiestoExportado"):
        bloqueos.append(f"{servicio}: falta confirmar el manifiesto")
    informe = json.loads((directorio / f"{servicio}-trivy.json").read_text())
    resultados = informe.get("Results") or []
    avisos = [aviso for resultado in resultados for aviso in (resultado.get("Vulnerabilities") or [])]
    criticos = sum(aviso["Severity"] == "CRITICAL" for aviso in avisos)
    altos = sum(aviso["Severity"] == "HIGH" for aviso in avisos)
    secretos = sum(len(resultado.get("Secrets") or []) for resultado in resultados)
    print(f"{servicio}: {criticos} críticos, {altos} altos, {secretos} secretos")
    if not resultados or criticos or secretos:
        bloqueos.append(f"{servicio}: revisar escaneo")
    if servicio == "postgres" and any(aviso["VulnerabilityID"] == "CVE-2026-6653" for aviso in avisos):
        bloqueos.append("postgres: reapareció CVE-2026-6653")
if bloqueos:
    raise SystemExit("\n".join(bloqueos))
PY
