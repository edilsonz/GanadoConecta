"""Distingue el ID de configuración y el manifiesto en un docker image save."""

import hashlib
import json
import sys
import tarfile


def descriptor(blob):
    return "sha256:" + hashlib.sha256(blob).hexdigest()


def inventario(archivo, identificador, plataforma):
    resultado = {
        "idDocker": identificador,
        "plataforma": plataforma,
        "configuracion": None,
        "manifiestoExportado": None,
        "indicesExportados": [],
    }
    with tarfile.open(archivo, "r") as imagen:
        try:
            indice = imagen.extractfile("index.json").read()
        except KeyError:
            return resultado
        pendientes = [(descriptor(indice), json.loads(indice))]

        def leer_blob(identidad):
            algoritmo, huella = identidad.split(":", 1)
            contenido = imagen.extractfile(f"blobs/{algoritmo}/{huella}").read()
            if descriptor(contenido) != identidad:
                raise ValueError("El contenido exportado no coincide con su descriptor")
            return json.loads(contenido)

        while pendientes:
            identidad, manifiesto = pendientes.pop()
            if "manifests" in manifiesto:
                resultado["indicesExportados"].append(identidad)
                for candidato in manifiesto["manifests"]:
                    if candidato.get("annotations", {}).get("vnd.docker.reference.type") == "attestation-manifest":
                        continue
                    pendientes.append((candidato["digest"], leer_blob(candidato["digest"])))
            elif "config" in manifiesto:
                config = manifiesto["config"]["digest"]
                metadatos = leer_blob(config)
                objetivo = metadatos.get("os", "") + "/" + metadatos.get("architecture", "")
                if objetivo == plataforma:
                    resultado["manifiestoExportado"] = identidad
                    resultado["configuracion"] = config
    return resultado


if __name__ == "__main__":
    print(json.dumps(inventario(*sys.argv[1:]), indent=2))
