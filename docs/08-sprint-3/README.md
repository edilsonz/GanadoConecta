# Sprint 3 · Demostración académica en AWS

La demostración utiliza la EC2 t4g.small ARM64 en Ohio y la versión de aplicación `568f4b2`, con volúmenes separados del piloto y datos exclusivamente sintéticos. [Vista de despliegue editable Draw.io, página 4](../04-modelo-c4/diagramas/ganadoconecta-c4.drawio)

## Acceso durante la demostración pública

La excepción académica aprobada vence el **4 de diciembre de 2026 a las 13:58:56, hora de Lima** (18:58:56 UTC). Durante la ventana, abrir [GanadoConecta](https://ganadoconecta.duckdns.org/) directamente en el navegador. Seleccionar **Iniciar sesión** y usar la cuenta sintética de demostración entregada por un canal privado. El registro público está bloqueado.

Para revisar el flujo privado, seleccionar **Ensayo aislado** con el rol Editor y abrir la ficha de **Luna Sintética**. En **Catálogo público → Ver anuncios de ganado** se muestra el anuncio sintético y su fotografía. Se puede instalar la PWA desde el menú de Chrome cuando el navegador ofrezca esa opción. Los datos de la demostración se mantienen sintéticos.

El operador puede recuperar las credenciales en una terminal privada del mismo usuario de Windows que las custodia mediante DPAPI. El archivo no se entrega a la docente. Se comparte únicamente la credencial por un canal privado.

```powershell
& (Join-Path $env:LOCALAPPDATA 'GanadoConecta\AWS\demo-sprint3\ver-credenciales.ps1')
```

## Acceso administrativo por túnel

1. Confirmar que la instancia esté encendida y que DuckDNS apunte a su IPv4 pública actual. El servicio `ganadoconecta-demo-dns.service` actualiza el registro al arrancar. Una parada y un nuevo arranque pueden cambiar esa IPv4.
2. Abrir una terminal PowerShell desde el equipo administrativo y mantenerla abierta. Utilizar la clave privada y el registro de host del piloto que se guardaron fuera del repositorio.

   ```powershell
   $gcSsh = Join-Path $env:LOCALAPPDATA 'GanadoConecta\AWS\piloto-ec2'
   ssh.exe -N -L 127.0.0.1:443:127.0.0.1:443 -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o HostKeyAlias=ganadoconecta-prod-piloto -o "UserKnownHostsFile=$gcSsh\known_hosts-piloto" -i "$gcSsh\ganadoconecta-piloto-ed25519" ubuntu@ganadoconecta.duckdns.org
   ```

3. Abrir otra terminal. Probar el certificado y la salud de la API. Chrome usa un perfil separado y resuelve el dominio a la entrada local del túnel, conservando el dominio en la URL y en la validación TLS.

   ```powershell
   curl.exe --fail --silent --show-error --noproxy '*' --resolve ganadoconecta.duckdns.org:443:127.0.0.1 https://ganadoconecta.duckdns.org/api/health
   $gcChrome = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
   $gcPerfil = Join-Path $env:LOCALAPPDATA 'GanadoConecta\Chrome-Sprint3'
   & $gcChrome '--no-proxy-server' '--host-resolver-rules=MAP ganadoconecta.duckdns.org 127.0.0.1' "--user-data-dir=$gcPerfil" 'https://ganadoconecta.duckdns.org/'
   ```

4. Presentar la portada y entrar con una cuenta sintética de la demostración. Mostrar la ganadería y la ficha de un animal sintético. Compartir la ventana del navegador durante la sustentación y mantener las credenciales fuera de las capturas.

## Operación y recuperación

- SSH `22/tcp` queda limitado a la IPv4 administrativa. Solo el proxy publica HTTPS `443/tcp` durante la excepción. El cierre vuelve a enlazar Nginx a `127.0.0.1:443`. Spring Boot, PostgreSQL y Redis quedan en redes internas de Compose. La IA permanece desactivada.
- El [perfil académico](../../infra/produccion/compose.demo-academica.yaml) aplica límites de Nginx de 12 solicitudes por segundo por IP, 60 por segundo en total, 12 por minuto por IP para login y renovación, y 24 solicitudes simultáneas por IP. Las solicitudes limitadas reciben HTTP 429. Bloquea el registro y las API administrativas mediante HTTP 403, y los tipos de contenido XML mediante HTTP 415.
- El firewall local usa un elemento de `nftables` con caducidad automática para 443 antes de que Docker redirija el tráfico. En paralelo, `ganadoconecta-demo-cierre.timer` ejecuta el cierre de [ventana-academica.sh](../../infra/produccion/publicacion/ventana-academica.sh) y restablece loopback sin modificar datos. El proxy público no se reinicia automáticamente tras un reinicio del servidor. Una vez cerrada la ventana se retira también la regla académica de 443 del grupo de seguridad como limpieza administrativa.
- DuckDNS publica la IPv4 y proporciona el TXT para Let's Encrypt mediante DNS-01. El token se entrega por entrada estándar de SSH y se guarda con permisos `0400` para root. Los archivos de cuenta ACME y las claves TLS permanecen fuera de Git. La unidad `ganadoconecta-demo-tls.timer` comprueba la renovación a diario y la solicita cuando quedan 30 días o menos. [Actualización DNS](../../infra/produccion/publicacion/actualizar-dns.sh) · [Renovación](../../infra/produccion/publicacion/renovar-tls.sh)
- El temporizador `ganadoconecta-demo-recursos.timer` se ejecuta cada cinco minutos. Comprueba la salud HTTPS, Docker, memoria, disco y la vigencia TLS. Consultar el resultado con `sudo journalctl -u ganadoconecta-demo-recursos.service -n 20 --no-pager`. Las métricas pueden verse mediante SSH y el panel EC2 existente. [Comprobación de recursos](../../infra/produccion/publicacion/comprobar-recursos.sh)
- El temporizador `ganadoconecta-demo-respaldo.timer` genera una copia consistente diaria de PostgreSQL y fotografías a las 03:00, hora de Lima, mientras EC2 esté activa. La extracción externa se ejecuta desde el equipo administrativo. La clave privada de recuperación y su contraseña protegida por Windows se custodian fuera de EC2. [Extracción cifrada](../../infra/produccion/publicacion/extraer-copia-cifrada.sh) · [Procedimientos generales](../../infra/produccion/PUBLICACION-EC2.md)

La extracción se puede repetir desde la raíz del repositorio en Git Bash. El alias local `ganadoconecta-demo` usa el subdominio DuckDNS y la misma clave SSH que el túnel. La identidad de EC2 se comprueba incluso cuando cambia su IPv4.

```bash
base_local="$(cygpath -u "$LOCALAPPDATA")/GanadoConecta/AWS/demo-sprint3"
export GNUPGHOME="$base_local/gnupg"
export GANADOCONECTA_SSH_CONFIG="$base_local/ssh-config"
export GANADOCONECTA_BASE=/srv/ganadoconecta-demo
bash infra/produccion/publicacion/extraer-copia-cifrada.sh ganadoconecta-demo ultima \
  "$base_local/copias-externas" "$(tr -d '\r\n' < "$base_local/huella-gpg.txt")"
```

## Condición de publicación

Debian sigue marcando Trixie afectado por CVE-2026-6653. La excepción de 72 horas está aprobada únicamente para esta demostración sintética. La exposición se reduce mediante el aislamiento de PostgreSQL, los contratos JSON y JPEG/PNG existentes, el rechazo de tipos XML y la autenticación de los datos privados. Persiste el riesgo de denegación de servicio si XML manipulado llega a ejecutarse en PostgreSQL mediante una ruta que elude esas barreras. Un despliegue permanente requiere una nueva decisión de seguridad. [Estado en Debian](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Evaluación ARM64 y Alpine](../../infra/produccion/SEGURIDAD-IMAGENES.md)

## Evidencia de preparación

| Comprobación del 1 de diciembre de 2026 | Resultado |
| --- | --- |
| Despliegue en EC2 | Artefactos e imágenes ARM64 reutilizados y verificados. PostgreSQL, Redis, Spring Boot y Nginx saludables. Contenedores del piloto detenidos y volúmenes originales conservados. |
| Recorrido sintético | La prueba por HTTPS con un certificado provisional de confianza explícita verificó la portada, los recursos PWA, registro, autenticación, alta de ganadería, ficha, anuncio y fotografía. La prueba se ejecutó mediante API y solicitudes HTTPS. |
| Aislamiento del despliegue | Solo Nginx publica 443 durante la ventana. El grupo de seguridad conserva el ingreso SSH exclusivamente administrativo. FastAPI y Ollama permanecen desactivados. |
| Recursos de referencia | 982 MiB de memoria disponible tras detener los contenedores del piloto. Disco del servidor al 17 %. Tres consultas internas de salud devolvieron HTTP 200 en 25–35 ms. Estas cifras corresponden al ensayo de humo. |
| Monitor de recursos | Comprobación correcta de recursos, salud de contenedores y alerta de vencimiento a menos de 14 días. Monitorización periódica activa y servicio ejecutado correctamente con el certificado Let's Encrypt. |
| Respaldo externo | Una copia OpenPGP de 20 649 bytes guardada en el equipo administrativo. Se descifró en memoria y se verificaron SHA-256, el formato del volcado de PostgreSQL y el archivo de fotografías. |
| DuckDNS y Let's Encrypt | Registro A actualizado a la IPv4 de EC2. Emisión de ensayo y producción por DNS-01. Cadena pública y nombre verificados. El certificado instalado vence el 1 de marzo de 2027. |
| HTTPS en Windows | Chrome headless mostró la portada por el túnel con validación normal. `/api/health` devolvió HTTP 200 y `UP`. El manifiesto y el service worker se sirvieron por HTTPS. AVG presentó su propio certificado en el reenvío local de Windows. Una comprobación por el flujo directo de SSH verificó el certificado de origen con las CA públicas de Node. |
| Renovación | El temporizador diario está habilitado. La ejecución de comprobación finalizó correctamente con el certificado vigente y sin forzar otra emisión. |
| Controles académicos | `nginx -t` correcto. Pruebas privadas con respuestas 403 para registro y administración, 415 para XML y 429 al superar el límite de autenticación. La caducidad de la regla local se comprobó con una ventana corta aislada. |
| Acceso público directo | `/api/health` respondió HTTP 200 desde Windows, por Internet y sin túnel. Chrome validó el inicio de sesión como Editor, la ganadería, la ficha, la fotografía y el cierre de sesión. Una solicitud sin sesión al listado privado devolvió HTTP 401. |
| Instalación de la PWA | Chrome comprobó un service worker activo, un manifiesto en modo `standalone` y cero errores de instalabilidad. Mediante DevTools por tubería se instaló, abrió y retiró la PWA en un perfil temporal, por Internet y sin túnel. |
