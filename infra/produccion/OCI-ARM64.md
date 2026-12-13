# GanadoConecta en Oracle Cloud Always Free ARM64

El perfil usa una instancia `VM.Standard.A1.Flex` con Ubuntu 24.04 LTS `aarch64`. Oracle documenta actualmente 1.500 horas OCPU y 9.000 horas-GB mensuales para A1, equivalentes a 2 OCPUs y 12 GB de RAM en uso continuo. Seleccionar una imagen marcada **Always Free-eligible** en la región de origen y confirmar el cupo y la capacidad en la consola. Como punto de partida, reservar alrededor de 50 GB de disco para el sistema, Docker y el piloto. Oracle indica que los volúmenes de arranque y bloque comparten 200 GB de la asignación gratuita. La capacidad y la continuidad están sujetas a disponibilidad y a la política de recuperación de instancias inactivas. [Límites y condiciones de Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## Preparar la instancia cuando esté disponible

Oracle Santiago sigue reportando `Out of capacity`. Mantener pausados los reintentos automáticos de creación y usar la [guía de Amazon EC2](AWS-EC2.md) para evaluar la alternativa. Reanudar la preparación en OCI cuando exista capacidad disponible.

1. Crear la instancia en una subred pública si entregará HTTPS directamente. Restringir SSH TCP 22 al origen administrativo. Abrir TCP 443 público cuando se autorice la salida. Verificar las reglas efectivas del NSG, la lista de seguridad de la subred y el firewall del sistema. Aplicar el procedimiento de Oracle para el firewall de su imagen Ubuntu y conservar sus reglas esenciales. Reservar los puertos de PostgreSQL, Redis y APIs internas a las redes de Compose. [Reglas de OCI](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/securityrules.htm) · [Reglas de las imágenes de plataforma](https://docs.oracle.com/en-us/iaas/Content/Compute/References/images.htm)
2. Configurar el nombre público y apuntar su registro DNS a la IP pública asignada. Instalar una cadena HTTPS de confianza. Si se usa ACME DNS-01, el cierre puede mantener TCP 80 sin publicar. Preparar secretos y certificados fuera de Git según la [guía de Linux](README.md).
3. Instalar Docker Engine para Ubuntu, Buildx y Compose v2 desde el repositorio oficial. Confirmar la arquitectura del host antes de compilar. [Instalación oficial de Docker para Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

```sh
test "$(dpkg --print-architecture)" = arm64
test "$(uname -m)" = aarch64
docker version
docker buildx version
docker compose version
```

## Construir y validar el perfil en ARM64

Desde la revisión aprobada, preparar el entorno como indica la guía Linux. Definir el origen HTTPS exacto, `HTTPS_PORT=443`, `RELEASE_TAG`, `DATA_TAG` y `POSTGRES_NOBLE_TAG` a partir de las imágenes ARM64 verificadas. Mantener `IA_ACTIVA=false` y `PUBLIC_BIND=127.0.0.1` en la preparación. Para instalaciones con datos previos, [restaurar la copia lógica en volúmenes nuevos](RESPALDO-Y-RECUPERACION.md#migración-lógica-desde-trixie-a-noble). La apertura exige autorización separada.

```sh
dc() {
  docker compose --env-file /srv/ganadoconecta/produccion.env -p ganadoconecta \
    -f infra/produccion/compose.yaml -f infra/produccion/compose.oci-arm64.yaml "$@"
}
unset RELEASE_TAG DATA_TAG POSTGRES_NOBLE_TAG IA_ACTIVA COMPOSE_PROFILES DOCKER_DEFAULT_PLATFORM
dc config --quiet
dc build frontend backend postgres redis
dc config --images | sort -u | while IFS= read -r imagen; do
  docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' "$imagen" || exit 1
  test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$imagen")" = linux/arm64 || exit 1
done
```

Registrar y escanear los **digests ARM64** que se instalarán. Los resultados de seguridad amd64 sirven como antecedente. Antes de abrir tráfico, completar el [cierre de seguridad](SEGURIDAD-IMAGENES.md) con los artefactos nativos y resolver o aceptar el riesgo residual registrado.

```sh
IA_ACTIVA=false dc up -d --wait --wait-timeout 420 --no-build --pull never postgres redis backend frontend
dc ps
curl --fail --silent --show-error --max-time 15 --resolve ganadoconecta.example:443:127.0.0.1 \
  'https://ganadoconecta.example/api/health'
```

Sustituir `ganadoconecta.example` por el nombre del certificado en ambos argumentos de `curl`. Tras habilitar el ingreso público, repetir la comprobación desde fuera de OCI sin `--resolve`. El límite agregado de CPU del núcleo es de 2 OCPUs. PostgreSQL y Spring Boot disponen de ventanas de arranque para inicialización y Flyway. El perfil reserva la inferencia para una evaluación posterior de recursos, latencia y memoria en el servidor real. Verificar la capacidad del núcleo con carga representativa antes de asignarle un compromiso de servicio.

Comprobar el kernel con `uname -r` y aplicar las actualizaciones de Ubuntu suministradas para la instancia antes de validar Redis. En Docker Desktop amd64 ejecutando ARM64 por emulación apareció `ARM64-COW-BUG` y Redis se detuvo. Repetir la comprobación en el host ARM64 nativo con la protección activa. [Comprobación de Redis en ARM64](https://github.com/redis/redis/issues/13107) · [Actualizaciones Ubuntu en OCI](https://docs.oracle.com/en-us/iaas/Content/Compute/References/images.htm)

## Respaldo, recuperación y rollback

Usar los volúmenes persistentes del Compose. Guardar copias verificadas y cifradas fuera de la VM para poder recuperar los datos si la instancia se pierde. Emplear una copia lógica de PostgreSQL al mover datos entre `amd64` y `arm64`, junto con el archivo de fotografías. Restaurar en un proyecto vacío y comprobar recuentos, colaciones, salud, inicio de sesión y acceso a una foto de muestra antes de transferir tráfico. [Portabilidad de `pg_dump`](https://www.postgresql.org/docs/17/app-pgdump.html)

```sh
export COMPOSE_FILE=infra/produccion/compose.yaml:infra/produccion/compose.oci-arm64.yaml
sh infra/produccion/operar.sh /srv/ganadoconecta/produccion.env ganadoconecta guardar copia-AAAAMMDD-HHMM
```

Aplicar el mismo `COMPOSE_FILE` para los comandos de recuperación y rollback. Al revertir la aplicación, conservar `DATA_TAG` y `POSTGRES_NOBLE_TAG`. GitHub Actions construye en ARM64 nativo, comprueba versión de libxml2, redes, SCRAM, HTTPS y Flyway, y restaura una copia representativa en otro proyecto. El artefacto OCI identifica configuraciones, manifiestos exportados, SBOM y escaneos de la revisión del PR. La aprobación se basa en esa ejecución. [Guía de recuperación](RESPALDO-Y-RECUPERACION.md)

## Verificación reproducible

`bash tests/infra/oci-arm64.sh` prepara un proyecto sintético aislado. El flujo `Empaquetado OCI ARM64` lo ejecuta en un runner GitHub Ubuntu ARM64 nativo. La prueba exige imágenes ARM64, HTTPS, manifest, Service Worker, Flyway V1–V28 y una clave de caché creada por Redis autenticado. Una cuenta sintética crea una ganadería y descarga el PDF y las siete hojas XLSX a través de HTTPS para comprobar PDFBox y POI en la imagen ARM64. La verificación en la instancia OCI, incluidos su TLS, kernel y capacidad, corresponde a la futura ventana de despliegue. [Runner ARM64 de GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

En Docker Desktop se construyeron las cuatro imágenes del núcleo para `linux/arm64`. Se restauraron una copia lógica de PostgreSQL y las fotografías sintéticas procedentes de amd64 en un proyecto ARM64 independiente. Pasaron las sumas SHA-256 del respaldo y coincidieron las huellas de animales, pesajes, anuncios y migraciones Flyway. La colación permaneció en `en_US.utf8`, con glibc 2.41. El arranque emulado completo encontró la protección de Redis mencionada arriba. La prueba nativa permite verificar el núcleo con esa protección activa.
