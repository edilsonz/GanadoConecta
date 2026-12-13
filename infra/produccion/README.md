# Despliegue de GanadoConecta

El entorno está pensado para un servidor Linux con Docker Engine y Compose v2, disco persistente y un nombre DNS con un certificado HTTPS confiable. El único puerto publicado es el del proxy Nginx. El frontend compilado y `/api/` comparten origen. PostgreSQL, Redis, Spring Boot y el servicio de inferencia quedan en redes de Docker. Swagger permanece desactivado.

Usar la [guía de Amazon EC2 con Ubuntu 24.04 LTS](AWS-EC2.md) o el perfil de [OCI Ampere ARM64](OCI-ARM64.md). Ambos reutilizan el Compose de producción y el procedimiento de recuperación.

El correo de cuentas permanece desactivado por defecto. Para el piloto de entrega y su activación separada, seguir la [guía SMTP de SPEC-13](CORREO.md).

## 1. Preparar el servidor

- Punto de partida para una instalación piloto sin IA: 4 vCPU, 4 GiB de RAM y 30 GiB de SSD, más el espacio para fotos y copias. Con Qwen3, partir de 8 vCPU, 12 GiB de RAM y 50 GiB de SSD. Son estimaciones de dimensionamiento, sujetas a un ensayo con los datos, la concurrencia y el hardware del destino.
- Ollama puede funcionar en CPU. Una GPU es opcional y requiere configurar el runtime del fabricante. Para evaluar aceleración, partir de 6 GiB de VRAM disponible y comprobar consumo, latencia y concurrencia con el modelo y contexto efectivos. Este Compose utiliza CPU.
- Habilitar únicamente HTTPS en el firewall del servidor y restringir el acceso a Docker y SSH. Para publicar directamente, cambiar `PUBLIC_BIND` a la interfaz autorizada. El ejemplo enlaza únicamente a loopback. `PUBLIC_ORIGIN` debe ser la URL exacta que ve el navegador, con el puerto si difiere de 443 y sin barra final.

Ejecutar este bloque una sola vez desde la raíz del repositorio, en una sesión con privilegios para crear los directorios privados. Si la configuración ya existe, editarla en su lugar y conservar sus secretos.

```sh
umask 077
test ! -e /srv/ganadoconecta/produccion.env || exit 1
install -d -m 0700 /srv/ganadoconecta/secretos
install -d -m 0700 -o 10001 -g 10001 /srv/ganadoconecta/respaldos
install -m 0600 infra/produccion/.env.example /srv/ganadoconecta/produccion.env
cd /srv/ganadoconecta/secretos
for archivo in db-admin.txt db-app.txt redis.txt ia.txt; do
  test ! -e "$archivo" || exit 1
  clave=$(openssl rand -hex 32) || exit 1
  printf '%s' "$clave" > "$archivo"
  unset clave
done
test ! -e jwt-private.pem && test ! -e jwt-public.pem || exit 1
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out jwt-private.pem
openssl pkey -in jwt-private.pem -pubout -out jwt-public.pem
chmod 0444 db-admin.txt db-app.txt redis.txt ia.txt jwt-private.pem jwt-public.pem
```

Instalar la cadena del nombre público en `tls-fullchain.pem` y su clave en `tls-private.pem` en ese directorio. En Compose local los secretos de tipo `file` son montajes de archivos y conservan los permisos del host. Mantener el directorio en `0700` y permitir lectura dentro del contenedor a los procesos que la requieren. Para esta configuración, los archivos `db-admin.txt`, `db-app.txt`, `redis.txt`, `ia.txt`, `jwt-private.pem` y `jwt-public.pem` pueden quedar en `0444` dentro del directorio privado. La clave TLS puede quedar en `0400` para el proceso maestro de Nginx. En Docker rootless o con mapeo de usuarios, validar los UID y permisos antes de iniciar. Usar un almacén de secretos para distribuir y rotar archivos cuando el entorno lo permita.

La inicialización crea `ganadoconecta_app` como rol sin privilegios de superusuario y dueño de la base de la aplicación. Flyway necesita los permisos de dueño para aplicar migraciones. Cambiar un archivo de contraseña por sí solo no cambia la contraseña de un rol PostgreSQL ya inicializado. Coordinar `ALTER ROLE`, los archivos y el reinicio. Rotar claves JWT implica gestionar las sesiones afectadas.

## 2. Construir e iniciar

Editar `/srv/ganadoconecta/produccion.env` con el dominio, puerto e interfaz autorizada. Definir `RELEASE_TAG` para la aplicación, `DATA_TAG` para Redis y el valor obligatorio `POSTGRES_NOBLE_TAG` para PostgreSQL 17.12 y respaldo. Mantener `IA_ACTIVA=false` y definir `PUBLIC_ORIGIN` sin barra final. Ejecutar desde la raíz del repositorio con Docker Engine, Compose v2, `openssl`, `curl` y las imágenes aprobadas para el servidor. Si el proyecto ya tiene datos en Trixie, realizar primero la [migración lógica en otro proyecto](RESPALDO-Y-RECUPERACION.md#migración-lógica-desde-trixie-a-noble).

```sh
dc() { docker compose --env-file /srv/ganadoconecta/produccion.env -f infra/produccion/compose.yaml -p ganadoconecta "$@"; }
unset RELEASE_TAG DATA_TAG POSTGRES_NOBLE_TAG IA_ACTIVA COMPOSE_PROFILES
dc config --quiet
dc config --images
```

Preparar las imágenes antes de abrir el tráfico. Si se construyen en el servidor, usar `dc build frontend backend postgres redis`. PostgreSQL y Redis parten de bases oficiales fijadas por digest y reciben parches de sus repositorios de sistema. El servicio de respaldo usa la misma imagen de PostgreSQL. Escanear las imágenes resultantes por sus identificadores porque los paquetes de los repositorios pueden cambiar entre compilaciones. Si se reciben imágenes aprobadas como archivo, verificar su checksum y cargarlas con `docker load --input /ruta/ganadoconecta-imagenes.tar`. En ambos casos, comparar los IDs y la plataforma con el manifiesto de la publicación. Una etiqueta coincidente puede apuntar a una imagen distinta.

El servicio de datos usa `ganadoconecta/postgres-noble` y el volumen `postgres_noble`, distinto del volumen histórico `postgres`. Antes de iniciar comprueba Noble, la corrección de libxml2, PostgreSQL 17 y el marcador de inicialización del volumen. Para actualizar, generar una etiqueta nueva, respaldar y ensayar la restauración en otro proyecto antes de cambiar la etiqueta de datos. Trixie queda reservado para recuperación aislada.

```sh
dc config --images | sort -u | while IFS= read -r image; do
  docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}} {{json .RepoDigests}}' "$image" || exit 1
done
```

Con las referencias aprobadas disponibles localmente, arrancar el núcleo sin reconstruir ni descargar imágenes durante el arranque. Usar el mismo origen público configurado en el archivo de entorno para la última consulta.

```sh
IA_ACTIVA=false dc up -d --wait --wait-timeout 180 --no-build --pull never postgres redis backend frontend
dc ps
curl --fail --silent --show-error --max-time 15 'https://ganadoconecta.example/api/health'
```

Comprobar puerto y DNS, que la aplicación arranque con Flyway, registro/inicio/cierre de sesión, manifest y Service Worker, fotos públicas autorizadas y acceso privado. Para renovar el certificado, actualizar ambos archivos y recrear `frontend` con la misma etiqueta. Vigilar disponibilidad HTTPS y caducidad del certificado desde fuera del servidor. Confirmar que las copias y fotos se guardan en disco persistente con espacio suficiente.

### Inferencia opcional

Con `IA_ACTIVA=false` se puede publicar y operar el núcleo. Para habilitarla, iniciar primero Ollama y FastAPI. La red privada de inferencia solo lleva el puerto de FastAPI. Ollama escucha en loopback del espacio de red compartido con FastAPI. La segunda red de Ollama permite descargar el modelo y puede restringirse en el firewall del host una vez aprovisionado.

```sh
dc --profile ia build ia
dc --profile ia pull ollama
dc --profile ia up -d --wait --no-build --pull never ollama ia
dc --profile ia exec ollama ollama pull qwen3:4b-instruct-2507-q4_K_M
dc --profile ia exec ollama ollama run qwen3:4b-instruct-2507-q4_K_M 'Responde solo OK.'
dc --profile ia exec ollama ollama ps
```

Cambiar `IA_ACTIVA=true` y ejecutar `dc --profile ia up -d --wait backend`. El calentamiento es explícito para evitar bloquear el arranque del sistema o ejecutar inferencias al atender sondas. La retención configurada es de cinco minutos. Con una sola inferencia concurrente, medir el efecto de retenerlo más tiempo antes de aumentar el consumo de RAM. FastAPI reporta salud del proceso. La disponibilidad funcional de IA se valida con una consulta autorizada. Con el modelo caído, el asistente devuelve un error controlado y el catálogo, la autenticación y la gestión ganadera siguen operativos.

## 3. Operación y observabilidad

- `dc ps`, `dc logs --since 15m backend postgres redis frontend` y `docker stats --no-stream` permiten revisar salud, fallos y recursos. Las sondas existen por servicio y el backend requiere PostgreSQL saludable para iniciar. Redis admite caída con consulta directa a PostgreSQL.
- La salida de contenedores rota a cinco archivos de 10 MiB. Nginx registra estado, método, latencia y tamaño, sin URL, query, cuerpos o encabezados. Antes de centralizar registros, definir acceso y retención. Incorporar alertas de espacio libre, fallos HTTP, reinicios, CPU, memoria, estado de backups y caducidad TLS en el servidor elegido.
- Mantener versiones aplicadas de Flyway y respaldar antes de una actualización. Probar de nuevo la capacidad de la publicación en infraestructura representativa cuando cambien versiones, recursos o volumen de datos. Consultar la [guía de respaldo y rollback](RESPALDO-Y-RECUPERACION.md).
- Revisar el [inventario de archivos](ARCHIVOS-PUBLICACION.md) y el [cierre de seguridad de imágenes](SEGURIDAD-IMAGENES.md) antes de publicar.
