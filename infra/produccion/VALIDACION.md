# Validación de la preparación para producción

Fecha del ensayo: 30 de noviembre de 2026. Rama `develop`, base `b866ca5`. Se utilizaron los archivos de `.cache/auditoria-produccion/` como evidencia local y una base de pruebas nueva en el PostgreSQL de auditoría. El Compose de producción se probó con volúmenes y cuentas sintéticas propios. Las salidas locales pueden incluir identificadores de ensayo, por lo que no forman parte del código de despliegue.

## Seguridad de dependencias

Spring Boot 4.0.10 reemplaza 3.5.16. Gestiona el conjunto de versiones corregidas mediante su BOM. Springdoc sube a 3.0.3 por compatibilidad. Se utiliza Java 21 LTS en CI y en la imagen Temurin. Jackson 2 se mantiene mediante el módulo oficial de compatibilidad con Boot 4 para conservar la serialización existente y el rechazo de campos desconocidos. Flyway valida las 19 migraciones existentes.

| Componente resuelto | Avisos del inventario crítico y alto | Aplicabilidad en GanadoConecta |
|---|---|---|
| Tomcat 11.0.27 | `9xv2-5v5q-p794`, `f525-44xv-f2qj`, `gcx9-497g-6cp6`, `h3x4-894j-xpx5`, `mqg3-r7h5-24x4`, `h792-v28v-ppgr` | Componente activo para HTTP. Nginx termina TLS y se comunica por HTTP/1.1. La identidad usa JWT y Spring Security. El despliegue no configura autenticación DIGEST ni FORM de Tomcat, HTTP/2 con SNI en Tomcat o reglas de identidad en `web.xml`. Se actualizó el contenedor embebido completo por su exposición a entradas HTTP. |
| Spring Framework 7.0.11 | `j9f9-w8pj-32f8`, `pc63-qcmh-9cmg` | MVC está activo. El código revisado sirve JSON y delega el frontend a Nginx. No usa vistas XSLT ni fragmentos SSE, mecanismos de estos avisos, clasificados por el proveedor como medio y bajo respectivamente. |
| Netty 4.2.20.Final | `c4c3-7fpv-j4q5`, `558v-64gr-wgg4` | Dependencia de Lettuce en la conexión privada a Redis. La API pública se sirve con Tomcat, y GanadoConecta no usa Netty como servidor TLS con enrutamiento SNI ni como servidor de datos comprimidos de usuarios. |
| Jackson 2.21.8 y 3.1.8 | `7hhh-6rmp-j9qf`, `cxp5-3px4-pw24`, `p6pp-m3f8-5c89`, `q4xh-88c3-wmh7`, `wv8q-qhhj-9h54` | Las solicitudes públicas pasan por deserialización JSON. Se trataron como relevantes y se actualizaron las dos líneas resueltas por el árbol. |
| PostgreSQL JDBC 42.7.14 | `j92g-9f8w-j867` | Controlador activo en la red privada Docker. El aviso describe degradación de *channel binding* con TLS, modalidad que este Compose de un solo host no habilita para PostgreSQL. Se actualizó también para despliegues que usen TLS en ese enlace. |

Los códigos abreviados de la tabla llevan el prefijo `GHSA-`. OSV devolvió **0 avisos de 116 coordenadas Maven de ejecución** en `dependency:tree -Dscope=runtime`. El resultado cubre dependencias Java y el momento de la consulta. El cierre documenta por separado los avisos observados en los contenedores. La auditoría anterior encontró cero avisos de dependencia de ejecución npm y 20 moderados de desarrollo. [Publicación de Spring Boot](https://spring.io/blog/2026/11/20/spring-boot-4-0-10-available-now/) · [Compatibilidad Springdoc](https://springdoc.org/faq.html#what-is-the-compatibility-matrix-of-springdoc-openapi-with-spring-boot) · [Tomcat 11](https://tomcat.apache.org/security-11.html) · [Netty](https://github.com/netty/netty/security/advisories/GHSA-c4c3-7fpv-j4q5) · [pgJDBC](https://github.com/pgjdbc/pgjdbc/security/advisories/GHSA-j92g-9f8w-j867) · [OSV](https://osv.dev/)

## Regresión posterior a los cambios

| Comprobación | Resultado observado |
|---|---|
| Backend con PostgreSQL 17.12 y Redis 8.4.6 | 197/199 en la primera regresión. Fallaron dos casos de caché por la configuración de ACL del entorno. Con `REDIS_USER=default`, se repitió únicamente la clase afectada y sus cuatro pruebas pasaron. El mismo usuario quedó explícito en Compose. |
| RF19 | Seis casos de integración PostgreSQL y dos pruebas unitarias. Incluyen el nombre ajeno sin mencionar otra ganadería, referencias, revocación y continuidad ante indisponibilidad. |
| FastAPI | 8/8 casos, incluido secreto desde archivo y salud sin modelo. Se construyó con Python 3.14.5, como en CI. |
| Frontend | TypeScript y build PWA ejecutados dentro del Dockerfile. Se reutilizaron los resultados anteriores de 251 pruebas Vitest y 11 Jest porque el código del frontend se conservó. |

## Rendimiento disponible

El objetivo previo era p95 ≤ 2 s en consultas de animales y catálogo con 100 VU. Los resultados del Sprint 2 registraron p95 de **26,63 ms en frío** y **30,97 ms con Redis poblado**, con 0 % de errores y aproximadamente 84,9 req/s. Se reutilizaron esas corridas. La auditoría posterior interrumpió un smoke a 2 VU con 11 solicitudes por quedar 1.482 MiB de RAM libre. El objetivo histórico se cumplió en su entorno. La capacidad con el hardware, datos y límites de producción sigue por medirse. Véanse los documentos en [evidencias del Sprint 2](../../docs/07-sprint-2/).

Para RF19, la auditoría registró 25,13 s en frío y 0,738 a 1,891 s en caliente. Este antecedente sustenta la precarga explícita y la retención inicial de cinco minutos. La memoria libre de 1,11 GiB medida durante el ensayo queda por debajo de los 2,33 GiB que ocupa solo el archivo principal de pesos. La latencia del modelo bajo los límites del nuevo Compose queda pendiente de medir en el servidor objetivo.

## Ensayo con las imágenes de producción

- Compose validó su configuración con todos los perfiles. Se construyeron frontend, backend y FastAPI. El proyecto `gc-produccion-ensayo` alcanzó salud en Nginx, Spring Boot, PostgreSQL, Redis, FastAPI y Ollama. El backend arrancó con Temurin 21.0.13.1 LTS, mientras que las pruebas Maven del host se ejecutaron con Java 22 y compilación objetivo 21.
- Por HTTPS se comprobó el estado público, entrega de manifest y Service Worker, las cookies seguras del registro e inicio de sesión, la creación de una ganadería y un animal sintéticos, y la publicación y descarga de una foto de prueba. El cliente de prueba validó el certificado directamente desde la red del contenedor Nginx porque AVG reemplazó el certificado de la conexión tomada desde Windows.
- Con RF19 activo y Ollama sin un modelo cargado, la consulta sobre otro animal devolvió `INSUFICIENTE` sin fuentes. La consulta autorizada devolvió 503 en aproximadamente 0,21 s y la ficha siguió disponible. La inferencia real y la medición con Qwen3 bajo los límites del nuevo Compose quedan pendientes. Se conservaron la prueba de citas y la evidencia previa de inferencia real como antecedentes distintos.
- Se ejecutó `operar.sh guardar` con PostgreSQL y una foto creada por la API. `operar.sh recuperar` verificó ambos archivos SHA-256 y restauró en un proyecto vacío independiente. Un cliente HTTPS autenticó la cuenta recuperada, abrió la ficha, localizó el anuncio y comprobó que la fotografía pública recuperada tenía la misma huella SHA-256.
- Sobre el proyecto restaurado se activó una segunda etiqueta con imágenes locales de identificadores distintos y el mismo esquema. `operar.sh rollback` volvió a las imágenes iniciales. Se comprobó la etiqueta activa de ambos servicios, la salud HTTPS, la ficha, el anuncio y la huella de la foto. El ensayo verifica la reversión de imágenes compatibles. La recuperación ante un cambio incompatible de esquema corresponde al procedimiento de restauración en un proyecto separado.
- Después del rollback, una consulta HTTPS al catálogo creó una entrada en el Redis privado. Se detuvieron los dos proyectos de ensayo conservando sus volúmenes y copias. PostgreSQL y Redis habituales siguieron saludables.

## Cierre técnico

| Comprobación | Resultado del cierre |
|---|---|
| Backend con PostgreSQL sintético y Redis autenticado | **199/199**, con cero fallos, errores y omisiones. `verify` completó las pruebas. Windows bloqueó el renombrado del JAR en el paso posterior. El empaquetado se repitió en una copia aislada con `-DskipTests package` y terminó correctamente. |
| Frontend | **251/251 Vitest y 11/11 Jest**, TypeScript y build PWA correctos. |
| FastAPI | **8/8** sin regresiones. |
| Secretos y archivos privados | Trivy no detectó secretos en `HEAD` más los 52 archivos candidatos. El historial local no contiene rutas de archivos de entorno reales, claves, respaldos o carpetas privadas en las categorías revisadas. Se verificaron las reglas de exclusión con `git check-ignore`. |
| Arranque Linux | Los bloques de shell de la guía pasaron `bash -n`. `docker compose config` confirmó que el arranque predeterminado incluye frontend, backend, PostgreSQL y Redis. Los perfiles de IA y operación se validaron por separado. |

Se conservaron byte por byte los seis cambios preexistentes y `.vscode/settings.json`. La [lista de publicación](ARCHIVOS-PUBLICACION.md) detalla las rutas que corresponden a este incremento. Se reutilizó la evidencia de k6 y de restauración. La validación del cierre no inició un despliegue.

### Escaneo de imágenes por digest

Se exportaron por ID de contenido las imágenes locales del ensayo para `linux/amd64`. Trivy 0.76.2 se ejecutó en contenedores sin red. La base de vulnerabilidades utilizada se actualizó el 30 de noviembre de 2026 a las 20:08, hora de Lima. Los conteos representan coincidencias por paquete e imagen. La presencia de un aviso indica una dependencia incluida y requiere valorar si su código se ejecuta en el despliegue. [Trivy 0.76.2](https://github.com/aquasecurity/trivy/releases/tag/v0.76.2)

| Imagen | Digest exportado (`sha256`) | Críticas | Altas | Críticas y altas con parche |
|---|---|---:|---:|---:|
| Frontend Nginx | `1a4cee0be9ce01f26df30af78b16b2c56efa765170c1ce1701dd0aaf16e120cf` | 1 | 63 | 1 y 63 |
| Backend Spring Boot | `646e1306df774d74612b12982d284f0ae39770bd858f198fbb2d397f470e11fc` | 0 | 0 | 0 y 0 |
| FastAPI | `2e21073f68b7064ca86861be864374d36683452916f7f85c0846f256afa337a0` | 7 | 61 | 5 y 23 |
| PostgreSQL 17.12 | `0d938e975177bef9f1f61f3f9dbcf2e0aa0a139568f66d3415ed8892eb97f6ac` | 2 | 155 | 1 y 84 |
| Redis 8.4.6 Alpine | `0b0ae6770e7d416846dca4227382538fe4cc7e002e4feb04e4ade5fa851d920c` | 0 | 5 | 0 y 5 |
| Ollama 0.40.17 | `ccc42bcd3d5fcf7ab0d532b300382154e1a4da56fc666bdb313b78ebdd912754` | 0 | 1 | 0 y 1 |

- Nginx incluye `brotli-libs` con CVE-2026-111497 y parche disponible. PostgreSQL incluye CVE-2026-6653 en `libxml2` y CVE-2025-68121 en la biblioteca estándar Go del binario auxiliar `gosu`. Para `libxml2` la base utilizada no informó una versión corregida.
- El primer escaneo integral de Ollama venció mientras leía desde Windows. El reintento leyó el mismo archivo exportado en un volumen Linux y completó la revisión de capas y configuración. Confirmó la alerta alta CVE-2026-78661, con corrección en `golang.org/x/net` 0.62.0.
- Trivy marcó `/etc/ssl/private/ssl-cert-snakeoil.key` dentro de la imagen base de PostgreSQL. El Compose no referencia esa clave de ejemplo. Los secretos reales del despliegue se montan en tiempo de ejecución. El escaneo de Git arrojó cero hallazgos.
- Los JSON completos y los digests exactos quedaron en `.cache/auditoria-produccion/cierre-trivy/`. Los informes crudos y archivos exportados se conservan en esa ubicación ignorada por Git.

**Veredicto del ensayo inicial:** la validación funcional quedó cerrada. Los digests de esta tabla corresponden al ensayo previo al endurecimiento. Consultar los digests actualizados, las correcciones y las condiciones de aprobación en el [cierre de seguridad de imágenes](SEGURIDAD-IMAGENES.md).

## Condiciones antes de publicar

- Aprovisionar DNS, TLS de confianza, firewall, permisos del directorio de secretos y almacenamiento persistente en el servidor final. Validar la confianza TLS desde un cliente real y la instalación de la PWA en el origen definitivo.
- Fijar los digests aprobados según el [cierre de seguridad](SEGURIDAD-IMAGENES.md). Configurar observabilidad externa, copias cifradas fuera del servidor y una cadencia de restauración. Medir RPO, RTO y capacidad en el entorno elegido.
- Mantener `IA_ACTIVA=false` hasta verificar una respuesta real con Qwen3 y medir consumo, arranque en frío y latencia tras precarga del modelo. El núcleo de producción funciona de forma independiente.
## Verificación complementaria de Etapa 7

La revisión local de Etapa 7 exige conservar el arranque PWA, Google Identity Services y el lector QR al activar las cabeceras del proxy. El contrato se verifica contra Nginx mediante HTTPS local. La API y sus controles de origen, sesión, pertenencia y CSRF permanecen en Spring Boot.

Los puntos de operación y mantenimiento internos deben devolver 404 en el proxy. CSP debe restringir scripts a la aplicación y a Google GIS, y mantener la ejecución del Service Worker en el origen. La autorización de cámara queda limitada al origen de la aplicación. Se verifica que las cabeceras sobrevivan tanto en los recursos estáticos como en las respuestas de error. [Preparación y resultados de Etapa 7](ETAPA-7.md).

El arnés `tests/infra/oci-arm64.sh` usa Noble por defecto. En CI, `GC_SMOKE_RESTAURACION=1` activa el rechazo de un clúster preexistente sin marcador y la restauración de datos representativos en un proyecto distinto. Comprueba SCRAM, red privada, Flyway, HTTPS y exportaciones. El flujo genera configuración, manifiesto exportado, Trivy y SBOM para los cuatro servicios. La validación ARM64 corresponde exclusivamente a la revisión de su ejecución. [Resultados AMD64 y alcance](ETAPA-7.md#cierre-del-candidato-amd64).
