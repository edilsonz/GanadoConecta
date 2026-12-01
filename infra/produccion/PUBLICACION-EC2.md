# Preparación de la publicación HTTPS en EC2

La [demostración del Sprint 3](../../docs/08-sprint-3/README.md) tiene su propio proyecto Compose y un perfil académico con cierre automático. La excepción temporal y sus evidencias se documentan en esa guía.

**Estado al 1 de diciembre de 2026:** instancia detenida, piloto y volúmenes conservados, apertura pública pendiente. AWS confirmó `t4g.small` en Ohio, almacenamiento `gp3` cifrado de 30 GiB, IMDSv2 obligatorio y una única regla de entrada TCP 22 limitada a la IP administrativa `/32`. El proyecto continúa en Free plan con USD 100. La recompensa por lanzar EC2 aparece `IN_PROGRESS` por USD 20. [Actividades de Free Tier](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans-activities.html)

## 1. Decisión de seguridad previa a la publicación

| Aspecto | Evaluación |
| --- | --- |
| Componente | PostgreSQL 17.12 ARM64 sobre Debian Trixie. `libxml2` `2.12.7+dfsg+really2.9.14-2.1+deb13u3` sigue marcado como vulnerable a `CVE-2026-6653`. |
| Impacto | Pérdida de disponibilidad si un consumidor vulnerable procesa XML manipulado. La caída de PostgreSQL interrumpiría los flujos del núcleo. |
| Exposición y controles | Probabilidad baja con el diseño revisado. El backend recibe JSON, la revisión dirigida previa no encontró consultas XML ni XPath y Docker mantiene PostgreSQL en una red interna con SCRAM. Mantener solo HTTPS público y SSH con origen restringido. Los controles reducen la exposición y dejan riesgo si se obtiene acceso SQL o se incorpora un flujo de XML. |
| Alternativas | Esperar una corrección compatible en Trixie ARM64. Alpine eliminó el CVE en el escaneo previo, pero cambió la colación y sus utilidades no ejecutaron el respaldo actual. La variante evaluada también añadió un hallazgo crítico en `gosu`. |
| Disposición | **Bloqueo de publicación.** La autorización concedida cubrió el piloto privado con datos sintéticos. La apertura requiere una imagen corregida verificada o una aceptación expresa y temporal del titular para la exposición pública. Registrar versión, responsable, vigencia y motivo si se aprueba una excepción. |

Para verificar una corrección basta una prueba dirigida. Comprobar la versión aplicable de `libxml2:arm64`, escanear el digest final y restaurar una copia sintética aislada. Verificar orden de nombres acentuados, índices, Flyway y huellas de datos y fotos mediante el procedimiento ya ensayado. Mantener el volumen piloto hasta cerrar el cambio. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Evaluación y resultados previos](SEGURIDAD-IMAGENES.md)

## 2. Elegir nombre y preparar TLS

1. Reclamar manualmente `ganadoconecta.duckdns.org` en DuckDNS. Si está ocupado, intentar `ganadoconecta-gc.duckdns.org`. Ambos dieron NXDOMAIN en la consulta pública del 1 de diciembre. La disponibilidad se confirma al registrarlos. DuckDNS ofrece actualización de IPv4 y TXT para validación DNS-01. `dedyn.io` suspendió nuevas altas. El plan gratuito de No-IP carece de TXT y exige confirmar el nombre cada 30 días. [DuckDNS API](https://www.duckdns.org/spec.jsp) · [deSEC](https://desec.io/faq/) · [Límites de No-IP](https://www.noip.com/support/knowledgebase/free-enhanced-limitations)
2. Mantener una cuenta de DuckDNS dedicada al nombre y guardar el token fuera de Git con permisos `0400`. El operador actualiza el registro A con la IPv4 efectiva al arrancar EC2. La IPv4 automática puede cambiar al detener y volver a iniciar la instancia. Configurar en el host una tarea de arranque que vuelva a leer `public-ipv4` con IMDSv2 y actualice DuckDNS **solo después de autorizar la publicación**. Comprobar la propagación desde un resolvedor externo. Usar el archivo del token para evitar poner su valor en la línea de comandos o los registros. [IPv4 de EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-instance-addressing.html) · [IMDSv2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html)
3. Emitir con Let's Encrypt mediante DNS-01 y lego en Linux ARM64. Primero ensayar DNS-01 con el servidor de pruebas de Let's Encrypt en un directorio ACME separado. Emitir la cadena de confianza real cuando funcione. La validación DNS-01 permite obtener el certificado con TCP 80 y 443 cerrados, incluso desde otro equipo de administración. [Desafíos ACME](https://letsencrypt.org/docs/challenge-types/) · [Proveedor DuckDNS de lego](https://go-acme.github.io/lego/dns/duckdns/)
4. Instalar la cadena completa y la clave como `tls-fullchain.pem` y `tls-private.pem` en el directorio privado del **nuevo proyecto Compose**. Verificar coincidencia entre clave y certificado, SAN exacto y vigencia. Programar diariamente [renovar-tls.sh](publicacion/renovar-tls.sh). El auxiliar ejecuta lego v5 con margen de 30 días, valida la cadena y el par renovado, recrea solo `frontend` y recupera el par anterior si falla la activación. Docker monta cada archivo de secreto y recrear Nginx aplica el nuevo par. Mantener un control local de caducidad de 14 días. Los temporizadores de la instancia se ejecutan mientras está en marcha. [Comandos de lego v5](https://go-acme.github.io/lego/index.print.html)

Para la actualización de IPv4 tras la autorización, ejecutar en el host EC2 el siguiente bloque. El archivo `duckdns-token` contiene solo el token, sin salto de línea final. Programar el bloque como tarea de arranque y comprobar la respuesta de DNS después de reiniciar la VM.

```bash
set -euo pipefail
[[ "$DOMINIO" =~ ^[a-z0-9][a-z0-9-]*\.duckdns\.org$ ]]
metadata=http://169.254.169.254/latest
token_imds=$(curl -fsS --max-time 5 -X PUT \
    -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' "$metadata/api/token")
ipv4=$(curl -fsS --max-time 5 -H "X-aws-ec2-metadata-token: $token_imds" \
    "$metadata/meta-data/public-ipv4")
unset token_imds
respuesta=$(curl -fsS --max-time 15 --get https://www.duckdns.org/update \
    --data-urlencode "domains=${DOMINIO%.duckdns.org}" \
    --data-urlencode 'token@/srv/ganadoconecta-publico/secretos/duckdns-token' \
    --data-urlencode "ip=$ipv4")
test "$respuesta" = OK
```

Ejemplo de primera emisión en una terminal Linux administrada. Definir `DOMINIO` y `ACME_EMAIL` a partir del alta confirmada. Instalar un binario oficial lego v5 para ARM64 verificando su checksum. Los comandos usan el token en un archivo y requieren aceptar los términos de Let's Encrypt.

```bash
set -euo pipefail
umask 077
export DUCKDNS_TOKEN_FILE=/srv/ganadoconecta-publico/secretos/duckdns-token
lego run --server https://acme-staging-v02.api.letsencrypt.org/directory \
    --path /srv/ganadoconecta-publico/acme-staging --dns duckdns \
    --email "$ACME_EMAIL" --domains "$DOMINIO" --accept-tos
lego run --path /srv/ganadoconecta-publico/acme --dns duckdns \
    --email "$ACME_EMAIL" --domains "$DOMINIO" --accept-tos
certificados=/srv/ganadoconecta-publico/acme/certificates
secretos=/srv/ganadoconecta-publico/secretos
openssl verify -purpose sslserver -verify_hostname "$DOMINIO" \
    -untrusted "$certificados/$DOMINIO.crt" "$certificados/$DOMINIO.crt"
cmp <(openssl x509 -in "$certificados/$DOMINIO.crt" -noout -pubkey) \
    <(openssl pkey -in "$certificados/$DOMINIO.key" -pubout)
install -m 0644 "$certificados/$DOMINIO.crt" "$secretos/tls-fullchain.pem"
install -m 0400 "$certificados/$DOMINIO.key" "$secretos/tls-private.pem"
```

Instalar el auxiliar como `/usr/local/sbin/ganadoconecta-renovar-tls` con permisos `0755`. Crear `/etc/ganadoconecta-acme.env` con permisos `0600` y las variables `DOMINIO`, `ACME_EMAIL` y `GANADOCONECTA_REPO` con la ruta absoluta del despliegue. El valor del token queda en el archivo privado de DuckDNS. Probar una ejecución en loopback y habilitar el temporizador solo tras la prueba. [Convenciones de secretos y Compose](README.md)

```ini
# /etc/systemd/system/ganadoconecta-renovar-tls.service
[Unit]
Description=Renovación TLS de GanadoConecta
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
EnvironmentFile=/etc/ganadoconecta-acme.env
ExecStart=/usr/local/sbin/ganadoconecta-renovar-tls
```

```ini
# /etc/systemd/system/ganadoconecta-renovar-tls.timer
[Unit]
Description=Renovación diaria de GanadoConecta

[Timer]
OnCalendar=daily
Persistent=true
RandomizedDelaySec=30min

[Install]
WantedBy=timers.target
```

## 3. Respaldo cifrado y monitorización

### Copias

Usar los volúmenes separados de `ganadoconecta-publico`, sin montar los del piloto. Para el destino, usar un directorio fuera de Git en el equipo administrativo o un disco separado que el operador controle. Generar o importar una clave OpenPGP de recuperación y comprobar su huella completa. Custodiar la clave privada fuera de EC2. El auxiliar [extraer-copia-cifrada.sh](publicacion/extraer-copia-cifrada.sh) verifica las sumas en EC2 y cifra la transferencia SSH en el destino sin escribir un archivo plano allí. En Git Bash, usar el mismo alias SSH con llave dedicada y clave del servidor verificada.

```sh
# En EC2, desde la raíz del repo y dentro de la ventana de mantenimiento aprobada.
export COMPOSE_FILE=infra/produccion/compose.yaml:infra/produccion/compose.oci-arm64.yaml
sudo --preserve-env=COMPOSE_FILE sh infra/produccion/operar.sh \
    /srv/ganadoconecta-publico/produccion.env ganadoconecta-publico guardar "$COPIA"

# En el equipo administrativo. Resolver COPIA, DESTINO y HUELLA antes de programar.
bash infra/produccion/publicacion/extraer-copia-cifrada.sh \
    ganadoconecta-publico "$COPIA" "$DESTINO" "$HUELLA"
```

Programar una copia diaria en una ventana de mantenimiento y verificar que el equipo receptor esté disponible. El procedimiento pausa brevemente el backend para alinear la base y las fotos. Para la primera restauración, descifrar en un directorio privado aislado, comprobar `SHA256SUMS` y restaurar con un nuevo proyecto `-restauracion`. Validar filas, ficha y foto antes de depender de la copia. Acordar retención e intervalo con el titular. [Respaldo, restauración y rollback](RESPALDO-Y-RECUPERACION.md)

### Disponibilidad y recursos

- Preparar un monitor externo gratuito de Better Stack para `https://DOMINIO/api/health`, con comprobación cada 3 minutos y contacto verificado. Esperar HTTP 200 y el estado `UP`. Activarlo después de la apertura y ensayar la alerta en una ventana controlada. El plan gratuito ofrece comprobaciones de disponibilidad y los avisos anticipados de caducidad TLS se comprueban localmente. [Comprobaciones gratuitas](https://betterstack.com/uptime/) · [Caducidad TLS](https://betterstack.com/docs/uptime/ssl-certificate-monitor/)
- En EC2, usar las métricas básicas de CPU, saldo de créditos y comprobaciones de estado. Mantener el modo Standard y el monitoreo detallado deshabilitado. [Métricas EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html)
- Instalar [comprobar-recursos.sh](publicacion/comprobar-recursos.sh) con permisos de root. Registrar cada cinco minutos la RAM disponible, disco, carga y salud de los cuatro contenedores. El control marca memoria menor de 192 MiB, disco desde 80 % y certificado a menos de 14 días del vencimiento. Consultar `journalctl -u ganadoconecta-recursos.service` y revisar alertas consecutivas. Los umbrales son operativos y pueden ajustarse con mediciones del servicio.

Configuración preparada para `/etc/systemd/system/ganadoconecta-recursos.service` y `ganadoconecta-recursos.timer`. Instalar tras validar el entorno público en loopback, ejecutar el servicio una vez y habilitar el temporizador.

```ini
[Unit]
Description=Control local de recursos y salud de GanadoConecta
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/ganadoconecta-comprobar-recursos /srv/ganadoconecta-publico /srv/ganadoconecta-publico/secretos/tls-fullchain.pem
```

```ini
[Unit]
Description=Control periódico de GanadoConecta

[Timer]
OnBootSec=3min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
```

## 4. Secuencia y autorización de apertura

1. Confirmar el nombre, proveedor DNS, equipo destinatario de las copias y contacto del monitor. Resolver el riesgo de la sección 1 o registrar la excepción expresa. Confirmar desde qué IP administrativa se accederá.
2. Iniciar la misma instancia para la verificación necesaria. Detener el Compose piloto si arranca con el host. Conservar su directorio y volúmenes. Preparar `ganadoconecta-publico` con volúmenes nuevos en el mismo EBS, secretos propios, `IA_ACTIVA=false`, `PUBLIC_ORIGIN=https://DOMINIO`, `HTTPS_PORT=443` y `PUBLIC_BIND=127.0.0.1`. Cargar imágenes ARM64 verificadas antes de arrancar. Aplicar a PostgreSQL la decisión de seguridad aprobada. [Guía EC2](AWS-EC2.md)
3. Con TCP 443 todavía cerrado, verificar TLS y rutas usando `curl --fail --show-error --resolve "$DOMINIO:443:127.0.0.1" "https://$DOMINIO/api/health"`. Comprobar login, catálogo, ficha, foto y PWA con datos sintéticos en un entorno aislado. Verificar que el proxy publique solo el frontend, que las APIs internas y Swagger permanezcan cerrados y que PostgreSQL y Redis carezcan de mapeos de puerto. Completar la prueba de recuperación y comprobar el temporizador TLS.
4. **Tras autorización pública expresa**, fijar el registro A, cambiar `PUBLIC_BIND=0.0.0.0` y recrear `frontend`. Agregar **solo TCP 443 desde `0.0.0.0/0`** al grupo actual. Mantener **TCP 22 desde la IP administrativa `/32`**. Los puertos 80, 5432, 6379, 8080, 18081 y 11434 permanecen sin regla pública. Comprobar el grupo de seguridad efectivo y la respuesta externa. Activar el monitor.
5. Durante la apertura controlada, revisar errores, recursos, créditos de CPU, disponibilidad y respaldo. Registrar el identificador de la nueva regla. Para retirada rápida, revocar esa regla de 443 y volver a `PUBLIC_BIND=127.0.0.1`, dejando intactos SSH y los volúmenes. Si se aplaza la apertura, detener la instancia al terminar la verificación.

El piloto acredita memoria y estabilidad para tráfico sintético breve. El rendimiento público sostenido, las caídas del proveedor DNS, la recuperación fuera del host y la latencia de inferencia siguen siendo riesgos operativos por verificar. Mantener IA apagada en esta instancia.

## Verificaciones de esta preparación

- El Compose ARM64 renderizado con el entorno de prueba deja HTTPS en loopback y PostgreSQL y Redis en red interna. Conserva cuatro servicios activos y la IA desactivada.
- Un contenedor local sin red verificó la validación de certificados sintéticos, aplicación de la renovación, idempotencia, rechazo de un par incorrecto y rollback ante fallo de salud. La prueba del monitor detectó un contenedor sin sonda saludable y el vencimiento próximo del certificado.
- Una transferencia simulada cifró una copia sintética con GnuPG. Al descifrarla coincidieron las sumas de PostgreSQL y fotografías. Se comprobó el rechazo de destinos en Git, la protección contra sobreescritura y la limpieza tras un flujo SSH interrumpido.
- Quedan por verificar emisión ACME y renovación en DNS real, primera copia externa desde EC2 y recepción del aviso del monitor externo. La instancia permaneció detenida durante estas verificaciones.
