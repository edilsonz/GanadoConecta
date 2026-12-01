# GanadoConecta en Amazon EC2

Usar Ubuntu Server 24.04 LTS de Canonical y el [Compose de producción](compose.yaml). El mismo repositorio conserva el [perfil OCI Ampere ARM64](OCI-ARM64.md). Docker selecciona la arquitectura nativa de EC2 para el Compose base. PostgreSQL y las fotos siguen en volúmenes persistentes y el arranque inicial usa `IA_ACTIVA=false`.

## 1. Confirmar elegibilidad y capacidad

Para una cuenta nueva, AWS documenta un Free plan de hasta seis meses o hasta agotar los créditos, lo que ocurra primero. Otorga 100 USD iniciales y permite obtener hasta 100 USD adicionales. Confirmar en Billing el plan, el saldo y el vencimiento. Revisar la oferta efectiva en la región y el costo estimado de EC2, EBS gp3, IPv4 pública, tráfico saliente y almacenamiento de copias. Si algún componente requiere Paid plan o supera el margen de créditos, detener el aprovisionamiento. Preparar la salida y copiar los respaldos antes del vencimiento. [AWS Free Tier](https://aws.amazon.com/free/) · [EC2 elegible](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) · [AWS Pricing Calculator](https://calculator.aws/)

| Opción que se debe comprobar en la región | Arquitectura | Memoria | Uso previsto |
| --- | --- | --- | --- |
| `m7i-flex.large` | AMD64 | 8 GiB | Mayor margen para construir y probar el núcleo. Comparar el consumo de créditos antes de elegir. |
| `c7i-flex.large` | AMD64 | 4 GiB | Piloto del núcleo con 2 vCPU. Comprobar arranque y capacidad antes de habilitar tráfico. |
| `t4g.small` | ARM64 | 2 GiB | Prueba corta con imágenes precompiladas y verificadas. La capacidad para el núcleo completo queda por validar. Usar créditos de CPU en modo Standard. |

El núcleo limita sus cuatro contenedores a 1.536 MiB agregados. Para empezar, reservar 4 GiB de RAM y 30 GiB de SSD como mínimo estimado, más espacio para imágenes, fotos y copias. Medir espacio, memoria, tiempo de arranque y latencia en la instancia. Mantener FastAPI y Ollama desactivados hasta medir recursos e inferencia en el servidor. [Tipos de instancia EC2](https://docs.aws.amazon.com/ec2/latest/instancetypes/instance-types.html)

En la consola, seleccionar la AMI Ubuntu Server 24.04 LTS oficial de Canonical (`099720109477`) y la arquitectura de la instancia. Elegir `gp3` cifrado, exigir IMDSv2 con límite de salto 1, asociar una clave SSH y habilitar IPv4 pública solo después de revisar cómo se cubre su consumo. Usar una subred pública si se publicará HTTPS directamente. En el grupo de seguridad permitir TCP 22 exclusivamente desde la IP administrativa y abrir TCP 443 cuando se autorice la publicación. Los puertos de PostgreSQL, Redis, Spring Boot y FastAPI quedan en redes de Compose. [Ubuntu en EC2](https://documentation.ubuntu.com/aws/aws-how-to/instances/launch-ubuntu-ec2-instance/) · [Grupos de seguridad](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-security-groups.html) · [IMDSv2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html)

Desde PowerShell, con AWS CLI autenticado para consultas de solo lectura, comprobar el ID de la AMI en la región seleccionada. Usar `amd64` o `arm64` según la instancia y confirmar la etiqueta Free tier eligible en la consola.

```powershell
$region = 'REGION_ELEGIDA'
$arquitectura = 'amd64'
aws ec2 describe-instance-types --region $region --filters 'Name=free-tier-eligible,Values=true' --query 'InstanceTypes[].InstanceType' --output table
aws ssm get-parameter --region $region --name "/aws/service/canonical/ubuntu/server/24.04/stable/current/$arquitectura/hvm/ebs-gp3/ami-id" --query Parameter.Value --output text
```

## 2. Conectar e instalar Docker

Desde PowerShell, indicar la IP o DNS público de la instancia y la ruta de la clave privada guardada fuera de Git. Verificar la huella SSH mediante la consola o un canal administrativo confiable al conectar por primera vez.

```powershell
$servidor = 'IP_O_DNS_DE_LA_INSTANCIA'
$clave = Join-Path $env:USERPROFILE '.ssh\ganadoconecta-ec2.pem'
ssh -i $clave "ubuntu@$servidor"
```

En EC2, instalar Docker Engine, Buildx y Compose v2 desde el repositorio oficial de Ubuntu de Docker. Mantener los comandos de Docker bajo administración de root.

```sh
dpkg --print-architecture
uname -m
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl ufw
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSLo /etc/apt/keyrings/docker.asc https://download.docker.com/linux/ubuntu/gpg
sudo chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
sudo docker buildx version
```

Si se usa UFW, autorizar primero SSH desde la IP administrativa y confirmar una segunda conexión antes de cerrar la sesión inicial. Hacer cumplir el acceso al puerto publicado por Docker con el grupo de seguridad de EC2 y `PUBLIC_BIND`. Docker puede redirigir puertos publicados antes de las reglas de UFW. [Instalación oficial de Docker](https://docs.docker.com/engine/install/ubuntu/) · [Docker y UFW](https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw)

```sh
ADMIN_CIDR='IP_ADMINISTRATIVA/32'
sudo ufw default deny incoming
sudo ufw allow from "$ADMIN_CIDR" to any port 22 proto tcp
sudo ufw enable
sudo ufw status
```

## 3. Preparar y arrancar el núcleo

Verificar que `/var/lib/docker` y `/srv/ganadoconecta` estén en almacenamiento EBS persistente. EBS raíz o un volumen montado antes de arrancar Docker son opciones válidas. Revisar el comportamiento del volumen al terminar la instancia y el costo de retener volúmenes o snapshots. Guardar las claves y el archivo de entorno fuera de Git según el [procedimiento general](README.md#1-preparar-el-servidor).

En EC2, fijar la revisión probada. Si el acceso a Git requiere autenticación, transferir una copia verificada mediante SSH con una credencial administrada. Usar las imágenes aprobadas para la arquitectura seleccionada, o construirlas y verificarlas por identificador según la [guía general](README.md#2-construir-e-iniciar). En una máquina con 2 GiB usar únicamente imágenes ya compiladas para esa arquitectura.

```sh
sudo -i
install -d -m 0755 /opt
git clone --branch develop https://github.com/edilsonz/GanadoConecta.git /opt/GanadoConecta
cd /opt/GanadoConecta
git checkout --detach SHA_APROBADO
findmnt -T /var/lib/docker
findmnt -T /srv
```

Crear o editar `/srv/ganadoconecta/produccion.env` con los valores de [`.env.example`](.env.example). Usar el origen exacto `https://ganadoconecta.example` reemplazando el nombre por el del certificado, `HTTPS_PORT=443`, `PUBLIC_BIND=127.0.0.1`, etiquetas `RELEASE_TAG` y `DATA_TAG` aprobadas, y `IA_ACTIVA=false`. Instalar la cadena TLS confiable y la clave privada con los nombres y permisos definidos en la guía general. Obtener el certificado por un proceso autorizado. Usar DNS-01 si se debe mantener cerrado TCP 80.

```sh
cd /opt/GanadoConecta
dc() { docker compose --env-file /srv/ganadoconecta/produccion.env -f infra/produccion/compose.yaml -p ganadoconecta "$@"; }
unset COMPOSE_FILE COMPOSE_PROFILES DOCKER_DEFAULT_PLATFORM RELEASE_TAG DATA_TAG IA_ACTIVA
dc config --quiet
dc config --images
```

Si se construye en EC2, ejecutar `dc build frontend backend postgres redis`. Si se recibe un archivo del entorno de compilación, verificar su checksum con `sha256sum --check` y cargarlo con `docker load --input /ruta/ganadoconecta-imagenes.tar`. Comprobar que todas las imágenes coincidan con la arquitectura del host.

```sh
set -e
plataforma="linux/$(dpkg --print-architecture)"
dc config --images | sort -u | while IFS= read -r imagen; do
  docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' "$imagen" || exit 1
  test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$imagen")" = "$plataforma" || exit 1
done
IA_ACTIVA=false dc up -d --wait --wait-timeout 420 --no-build --pull never postgres redis backend frontend
dc ps
dominio='ganadoconecta.example'
curl --fail --silent --show-error --max-time 15 --resolve "$dominio:443:127.0.0.1" "https://$dominio/api/health"
docker stats --no-stream
```

Antes de publicar, comprobar registro e inicio de sesión con datos sintéticos, PWA, almacenamiento de fotos y recuperación aislada. Resolver o aceptar el [riesgo residual de PostgreSQL](SEGURIDAD-IMAGENES.md). Con publicación autorizada, configurar el DNS con la IP efectiva, cambiar `PUBLIC_BIND=0.0.0.0`, actualizar el grupo de seguridad y recrear solo el frontend con `dc up -d --wait --no-deps --force-recreate --no-build --pull never frontend`. Repetir la comprobación HTTPS desde fuera de EC2 con el DNS público. Si cambia la IPv4 al detener e iniciar EC2, volver a comprobar el DNS y la política de créditos.

## 4. Respaldo y salida de AWS

Usar el [procedimiento de respaldo, restauración aislada y rollback](RESPALDO-Y-RECUPERACION.md). Una copia en la misma instancia queda expuesta a la pérdida del servidor. Tras comprobar `SHA256SUMS`, cifrar y transferir una copia de PostgreSQL y fotos a almacenamiento independiente ya autorizado. Conservar por separado las claves necesarias y comprobar una restauración en el destino. Programar esta salida antes de agotar créditos. Un traslado entre arquitecturas utiliza la copia lógica, junto con los archivos de fotografías.

```sh
cd /opt/GanadoConecta
unset COMPOSE_FILE
sh infra/produccion/operar.sh /srv/ganadoconecta/produccion.env ganadoconecta guardar "copia-$(date +%Y%m%d-%H%M)"
```
