# Preparación para producción · Etapa 7

Revisión iniciada el 12 de diciembre de 2026 en `feat/etapa-7-produccion-calidad`, desde `54abd5bdd968e17adec8173b9e43c8d4917098f8`. El ensayo usa datos, credenciales, redes y volúmenes propios. La publicación requiere una decisión posterior. [Hoja de ruta](../../docs/HOJA-DE-RUTA.md#base-para-la-etapa-7) · [Trazabilidad](../../docs/06-evaluacion-sdd/matriz-trazabilidad.md) · [OpenAPI](../../docs/07-sprint-2/openapi/README.md).

## Seguridad e inventario

| Componente | Verificación y decisión |
|---|---|
| Java, Spring y dependencias transitivas | Inventario con `mvn dependency:tree` y consulta OSV de 176 coordenadas Maven de los alcances declarados. OSV devolvió cero coincidencias para ese inventario. Las dependencias de ejecución incluyen Spring Boot 4.0.10, Spring Security, Tomcat, Jackson, PostgreSQL JDBC y Flyway. El inventario contiene las versiones resueltas. El contenedor configura Java 21 y el equipo de prueba usó Java 22.0.1. |
| npm | Instalación limpia desde lockfile. La auditoría inicial encontró 1 crítico y 21 moderados en desarrollo y cero en el árbol de ejecución. `cross-spawn` se fijó en 7.1.1 sin cambiar React, TypeScript ni Vite. La auditoría posterior devuelve cero críticos, cero altos y 21 moderados. Estos últimos se relacionan con glob, minimatch y Terser en Jest y el build PWA. Cambiar versiones principales necesita una verificación distinta. |
| Python | Se inventariaron 30 dependencias de producción y pruebas del entorno aislado, incluidas 14 de ejecución. OSV devolvió cero coincidencias para esas coordenadas. FastAPI 0.165.0, Starlette 1.10.0, Uvicorn 0.54.0 y Python 3.14.5 mantienen el contrato privado. |
| PostgreSQL | PostgreSQL 17.12 sigue siendo la actualización publicada de la serie 17 consultada. El binario local de referencia AMD64 incluye `libxml2:amd64 2.12.7+dfsg+really2.9.14-2.1+deb13u3`. Debian sigue marcando esa versión de Trixie como vulnerable a CVE-2026-6653 y no indica actualización de seguridad para Trixie. El fallo requiere llegar al procesamiento de XML afectado y tiene impacto de disponibilidad. |
| Redis | La imagen local de referencia reportó Redis 8.4.6. PostgreSQL sigue siendo la autoridad del catálogo. Las claves contienen proyecciones públicas con caducidad. Se conserva la invalidación tras cambio de estado y el acceso a PostgreSQL ante fallo de caché. |
| Nginx y PWA | El proxy incorpora CSP, COOP y una política de permisos que admite cámara solo en el mismo origen. Los estilos locales en atributos y el elemento de estilo de Google GIS justifican las excepciones específicas de CSS. Los scripts siguen restringidos al origen y a la URL exacta de GIS. Actuator, OpenAPI privado, Swagger y el servicio de inferencia se excluyen del proxy público. |

El aviso crítico de `cross-spawn` se aplica a determinadas invocaciones de comandos en Windows con argumentos no confiables. El paquete estaba en el árbol de construcción y pruebas. La versión 7.1.1 también cubre el aviso de severidad alta cuya corrección requiere esa versión. [CVE-2026-137199](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) · [Aviso de escape de argumentos](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) · [CVE-2026-137197](https://github.com/advisories/GHSA-w3gc-668g-rf8f).

La disponibilidad de una revisión compatible de PostgreSQL se verificó frente a la serie oficial. Un cambio de etiquetas de PostgreSQL no corrige una biblioteca vulnerable de la distribución. Antes de adoptar una alternativa musl se requiere una restauración lógica independiente, comparación de Unicode, colación, índices, restricciones, extensiones y datos con V1–V28, y pruebas de negocio. El ensayo anterior de Alpine detectó diferencias de ordenamiento. Mantener control de acceso SQL y redes privadas reduce exposición a la biblioteca, cuyo riesgo permanece hasta disponer de un candidato efectivo y validado. [PostgreSQL 17.12](https://www.postgresql.org/docs/17/release-17-12.html) · [Debian CVE-2026-6653](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Ensayos previos](SEGURIDAD-IMAGENES.md).

### Controles de aplicación

La regresión existente cubre identidad, CSRF, autorización por objeto, catálogos y revocación, incluidos los roles independientes de administración y moderación. Los recorridos HTTP se limitan al candidato sintético. Las exportaciones deben conservar textos como celdas de texto; la validez del PDF/XLSX y sus datos agregados se comprueba por separado. Las comprobaciones pendientes del candidato incluyen recorridos de fotos y QR, acceso público de Google GIS y evaluación integral de accesibilidad. [ASVS](https://owasp.org/www-project-application-security-verification-standard/) · [OWASP API Security](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

IndexedDB V5 mantiene AES-256-GCM, PBKDF2-HMAC-SHA256 de 600 000 iteraciones, 168 horas de autorización y migración por ámbito. Los registros históricos mantienen su formato hasta la migración. Perder la única frase puede impedir recuperar pendientes y no se conoce la revocación remota hasta recuperar conexión. Las pruebas automatizadas existentes cubren cifrado, aislamiento, cuota y recibos. El Service Worker precachea recursos de aplicación. Queda pendiente la comprobación de Cache Storage y actualización en el navegador del candidato. [SPEC-01](../../specs/SPEC-01-registro-ganado-offline/tasks.md#validaciones-finales-de-etapa-6).

La inferencia queda inactiva por defecto. FastAPI y Ollama usan una red privada, el secreto interno y un modelo local sin acceso SQL. El backend comprueba los permisos antes de reunir hechos y antes de devolver la respuesta. La cancelación de espera en React no acredita la interrupción de Ollama. El laboratorio previo registró 2,80 GB de VRAM residente; el contenedor de Ollama permite hasta 6 GiB y FastAPI 192 MiB. La EC2 documentada de 2 GiB se considera solo para el núcleo. Los 109 casos previos se conservan, sin reejecutar la evaluación ni habilitar el corpus. [SPEC-12](../../specs/SPEC-12-analisis-alertas-asistente/tasks.md).

## Candidato OCI y rendimiento

El ensayo de producción usa Nginx HTTPS en `127.0.0.1:18446`, PostgreSQL y Redis privados y claves sintéticas fuera de Git. Ejecutar desde la raíz del worktree, con Docker, Bash, OpenSSL y Python disponibles. `GC_SMOKE_IPAM_PREFIX` es opcional y está reservado para equipos con el pool Docker agotado. Elegir un prefijo privado de tres octetos, libre de redes Docker y rutas del host.

```bash
export GC_SMOKE_PLATFORM=linux/amd64
export GC_SMOKE_KEEP=1
export COMPOSE_PARALLEL_LIMIT=1
bash tests/infra/oci-arm64.sh
```

El mismo arnés conserva ARM64 como valor predeterminado para CI. Registra el resultado de Flyway, HTTPS, cabeceras y rutas, caché, PWA y exportaciones. Con el certificado público del ensayo en `GC_E2E_CERT`, usar `GC_E2E_ETAPA7_LOCAL=true node tests/e2e/etapa7-produccion.mjs` para el recorrido de Chrome aislado. El arnés solo acepta loopback. Se debe registrar plataforma, ID de contenido, digest del manifiesto cuando exista y SBOM de cada imagen final.

El arnés de carga mantiene EC01 para catálogo y animales. La variante `-Lecturas` añade dashboard, ficha, sanidad, pesajes, agenda y reportes. `-Etapa7` apunta a los servicios aislados y conserva los límites de memoria. Las escrituras, exportaciones, sincronización y respuestas frías requieren corridas separadas. La línea base anterior de 100 VU y pruebas de Sprint 2 se conserva como referencia histórica. [Arnés k6](../../tests/rendimiento/README.md) · [Sprint 2](../../docs/07-sprint-2/README.md).

## Recuperación y operación

El manifiesto exige los hashes de PostgreSQL y fotografías y rechaza duplicados o archivos ajenos. El formato 2 agrega la lista de Flyway, la versión de PostgreSQL y fecha UTC. Los respaldos del formato anterior siguen restaurándose con sus dos hashes. El ensayo de la Etapa 7 usa los scripts `operar.sh` y `respaldo.sh` en proyectos dedicados. La caché Redis se puede regenerar. [Respaldo y recuperación](RESPALDO-Y-RECUPERACION.md).

Para custodiar una copia fuera del servidor, verificar el manifiesto, crear un archivo con el dump, las fotografías y los metadatos, firmarlo con una clave del emisor y cifrarlo para el receptor mediante OpenPGP. La clave de recuperación debe estar separada de las copias y la huella autorizada del firmante debe verificarse por un canal distinto. Las sumas SHA-256 detectan diferencias en archivos; la firma de una clave verificada acredita procedencia. Durante rotación de claves se debe conservar el acceso a las copias todavía retenidas y probar restauración con la clave anterior. Propuesta inicial para aprobar de RPO ≤ 24 h y RTO ≤ 4 h, con copias cifradas diarias y retención inicial de 30 días. Medir transferencia y restauración en el entorno definitivo antes de aceptar esos objetivos.

Las sondas de salud, la rotación de logs, el monitoreo de la fecha TLS y la comprobación de recursos se mantienen ligeros. El script de publicación indica reinicios y alerta si el manifiesto local más reciente tiene 26 h o más. Comprobar por separado destino externo, retención y restauraciones. Los endpoints de diagnóstico se consultan por acceso administrativo privado. Para incidentes, conservar métricas y logs redactados, cerrar la exposición según el runbook, estabilizar los componentes y comparar la revisión antes de volver a abrir. [Operación](README.md#3-operación-y-observabilidad) · [Publicación](PUBLICACION-EC2.md).

## AWS, DNS y costes

El piloto documentado usó Ohio, una EC2 t4g.small ARM64 con 2 GiB, gp3 de 30 GiB y una ventana académica con vencimiento. AWS CLI 2.43.1 informó sesión caducada para el perfil existente. Quedan sin verificar estado real de instancia, reglas, cifrado, IMDSv2, créditos de CPU, IP, snapshots, plan y saldo. DuckDNS respondió a la consulta A, pero HTTPS agotó su tiempo de conexión. Esto deja sin verificar la cadena servida, la renovación efectiva y el cierre en AWS. [Configuración del piloto](../../docs/08-sprint-3/README.md) · [Acceso seguro](AWS-EC2.md).

| Alternativa | Capacidad y coste ilustrativo |
|---|---|
| A. t4g.small para núcleo | 2 vCPU y 2 GiB. Usar imágenes precompiladas e IA desactivada. Si la tarifa EC2 fuese 0,0168 USD/h, 730 h, una IPv4 y gp3 de 30 GiB a 0,08 USD/GiB-mes resultarían en 18,31 USD al mes antes de créditos, respaldos y tráfico. |
| B. t4g.medium para núcleo | 2 vCPU y 4 GiB. Con una tarifa supuesta de 0,0336 USD/h y los mismos supuestos de IPv4 y EBS serían 30,58 USD mensuales. Da margen para exportaciones; requiere medir carga. |
| C. Inferencia privada separada | Agrega un host dimensionado por medición de RAM, latencia y concurrencia. Por ejemplo, un host de 4 vCPU y 16 GiB a 0,1344 USD/h supuestos añadiría 98,11 USD mensuales de cómputo a 730 h, más volumen y copias. Evitar IPv4 pública en ese host y exigir TLS, autenticación y red privada. |
| D. Núcleo publicado e IA local en demostración | Coste del núcleo como A o B y coste local sin cuantificar. Separa el ensayo académico de la producción. |
| E. Infraestructura institucional | Evaluar capacidad, aislamiento, respaldo y quién opera el servicio. El coste marginal depende de la asignación institucional. |

La tarifa oficial verificada de IPv4 pública es 0,005 USD/h para IP asignada activa u ociosa. Los valores de cómputo y gp3 de la tabla son supuestos de trabajo hasta cotizar Ohio, y no incorporan impuestos, IOPS adicionales, snapshots, almacenamiento externo o egress fuera de franquicias. AWS publica la oferta t4g.small hasta el 31 de diciembre de 2026, sujeta a elegibilidad. La suspensión de la instancia no cancela por sí sola almacenamiento, snapshots o una IP elástica. Validar créditos y su vencimiento antes de decidir. Para una revisión académica, D mantiene el núcleo y permite comparar IA con el laboratorio existente. [AWS EC2](https://aws.amazon.com/ec2/pricing/on-demand/) · [AWS EBS](https://aws.amazon.com/ebs/pricing/) · [AWS IPv4](https://aws.amazon.com/vpc/pricing/) · [Oferta T4g](https://aws.amazon.com/ec2/instance-types/t4/) · [Calculadora](https://calculator.aws/).

## Correo, Google y privacidad

Para activar correo, elegir un dominio controlado y un subdominio remitente. Añadir los registros SPF, DKIM y MX de retorno que genere Resend, revisar DMARC y verificar desde DNS antes de activar SMTP. DuckDNS ofrece un TXT para el registro de la cuenta y su propagación bajo el subdominio. Se necesita un DNS con control de registros independientes para el envío completo. Mantener STARTTLS con validación de certificado, credencial exclusiva de envío, seguimiento de rebotes y límites operativos. El piloto real anterior sigue siendo la evidencia. Mantener `CORREO_REAL_DESDE` sin valor hasta autorización. [Configuración existente](CORREO.md) · [DNS de DuckDNS](https://www.duckdns.org/spec.jsp) · [Dominios Resend](https://resend.com/docs/dashboard/domains/introduction) · [SMTP](https://resend.com/docs/send-with-smtp) · [Límites y planes](https://resend.com/pricing).

En Google, el operador debe confirmar pantalla de consentimiento, estado de publicación, verificación aplicable, URL de privacidad y origen JavaScript HTTPS del dominio definitivo. Validar con el propietario una cuenta de prueba Google real tras establecer su primera contraseña y verificar la misma identidad y membresías con los dos métodos. La vinculación exige prueba explícita y siguen vigentes nonce, issuer, audience, expiración y subject. Para reautenticación se exige evidencia reciente conforme a SPEC-13. [Configuración GIS](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) · [Validación de token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) · [Seguridad GIS](https://developers.google.com/identity/siwg/security-bundle).

El responsable debe aprobar un aviso de privacidad y declarar las finalidades y periodos para cuenta, contacto, fotos, auditoría, notificaciones y respaldos. Limitar campos públicos, categorías de destinatarios y transferencias internacionales. Registrar bases y encargados cuando corresponda, establecer un canal verificable para información y derechos ARCO, y preparar un procedimiento de notificación de incidentes. El reglamento peruano dispone plazos diferenciados de respuesta y reglas para notificar incidentes. El operador debe confirmar su aplicabilidad, responsables, conservación y legitimación antes de publicar. [Reglamento de la Ley 29733](https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus) · [Derechos ARCO](https://www.gob.pe/9269-iniciar-procedimiento-para-el-ejercicio-de-derechos-de-acceso-rectificacion-cancelacion-y-oposicion).

## Evidencia de la revisión local

| Comprobación | Resultado observado |
|---|---|
| Regresión | Maven verify con PostgreSQL, Redis y Mailpit aislados, 236/236 con cero omitidas. Vitest 290/290, Jest 11/11, Python 8/8. Los resultados corresponden a cada herramienta y no se suman como casos independientes. OpenAPI, TypeScript y build PWA verificados. |
| Cobertura instrumentada | JaCoCo 86,68 % de líneas. Vitest 70,36 % de líneas y 57,30 % de ramas. Jest 98,38 % de líneas sobre su propio alcance. |
| PWA | Paquete inicial de 314,86 kB y 96,50 kB gzip, 24 recursos precacheados. El candidato sirvió HTML, manifiesto y Service Worker. |
| Candidato | Nginx, Spring Boot, PostgreSQL 17.12 y Redis 8.4.6 saludables en Compose de producción `linux/amd64`. Se verificaron cabeceras, bloqueo de rutas privadas de infraestructura, acceso sintético y exportaciones por HTTPS con confianza en el certificado exacto. El XLSX contenía siete hojas. `IA_ACTIVA=false`. |
| Dependencias de ejecución | OCI construidas tras refrescar las etapas de ejecución. OpenSSL y BusyBox de Alpine quedaron corregidos en Nginx y Redis. El backend aplica glibc de Ubuntu `2.35-0ubuntu3.19`. Trivy 0.76.2, base del 12 de diciembre de 2026 a las 20:11 de Lima, devolvió cero hallazgos críticos o altos para esos tres servicios. [Alpine BusyBox](https://security.alpinelinux.org/vuln/CVE-2026-140044) · [OpenSSL](https://mirror.openssl-library.org/news/vulnerabilities-3.5/index.html) · [Ubuntu USN-9730-1](https://ubuntu.com/security/notices/USN-9730-1). |
| PostgreSQL | 1 crítico y 75 altos en Trivy. Entre los altos aparecen avisos asociados a libxml2, paquetes de util-linux, SQLite y OpenSSL. La auditoría identifica paquetes instalados. Quedan pendientes la aplicabilidad individual de los altos y la validación de un sustituto con la misma semántica de colación. [Debian CVE-2026-6653](https://security-tracker.debian.org/tracker/CVE-2026-6653). |
| Carga pública | k6 2.4.0, 1 VU durante 15 s y 16 solicitudes HTTPS contando preparación. p50 8,81 ms, p95 27,08 ms, p99 28,03 ms, 1,05 solicitudes/s y cero errores. Se alternaron catálogo, manifiesto y salud. Las mediciones valen para loopback local y el conjunto sintético mínimo. |
| Continuidad de Redis | El catálogo respondió HTTP 200 con los mismos resultados antes, durante y después de detener Redis en el candidato. El conjunto era un catálogo vacío. Esta prueba confirma continuidad en ese caso. La regresión cubre invalidaciones y resultados con datos. |
| Recursos | Muestra puntual tras k6. Backend 469,9 MiB, PostgreSQL 52,4 MiB, Nginx 13,9 MiB y Redis 4,0 MiB. CPU en esa muestra 0,24 %, 12,21 %, 0 % y 0,25 %, respectivamente. En Windows se observó presión de memoria de hasta 99 % de compromiso durante la sesión. |
| Restauración y custodia | Copia 5 s y restauración 13,1 s con V1–V28, verificación de huella de un archivo sintético y recuentos idénticos en alcance mínimo. Se rechazó un manifiesto incompleto. Una prueba OpenPGP independiente comprobó firma, descifrado y rechazo de una copia truncada. |
| Rollback | El candidato retrocedió al build AMD64 previo con la misma versión de esquema y regresó a las imágenes corregidas. Se conservaron los nombres de los volúmenes de datos y fotos y los recuentos de 28 migraciones, un usuario y una ganadería sintéticos y cero animales. Los servicios terminaron saludables. |
| Accesibilidad y Chrome | Chrome en Windows devolvió `ERR_CERT_AUTHORITY_INVALID`. La huella del par TLS en Windows era distinta de la del certificado montado en Nginx y correspondía a la cadena de AVG Web/Mail Shield. El cliente dentro de la red Docker confió en el certificado esperado. Quedan pendientes los seis anchos, teclado, Lighthouse, capturas y dispositivos físicos. |

Las imágenes se inspeccionaron por ID de contenido local. Los cuatro SBOM CycloneDX y los IDs completos acompañan el paquete de evidencias. La ejecución ARM64 de CI corresponde a la base integrada. Quedan por construir y comprobar imágenes ARM64 de estos cambios, además de los contenedores de IA si se incorporan al candidato.

El ensayo HTTP y la prueba k6 corta no cubren los objetivos de 100 VU, vistas privadas bajo carga, saturación, escenarios comparables de caché fría y caliente, ni conjuntos de 100 a 10 000 animales. La medición privada y de consultas con EXPLAIN queda pendiente en un entorno con margen de memoria. Queda pendiente un ensayo de restauración que compruebe además referencias a fotos, anuncios, historial, sesiones, sincronización y recibos.

La revisión técnica puede usar este candidato local con sus límites registrados. Antes de aprobar publicación se requiere cerrar el riesgo de PostgreSQL, verificar las imágenes de la arquitectura objetivo, completar el ensayo con datos representativos y confirmar disponibilidad, seguridad y coste de la infraestructura. Hasta entonces se mantiene la IA inactiva y el HTTPS aislado en loopback.

## Cierre del candidato AMD64

El ensayo posterior construyó PostgreSQL `17.12-1.pgdg24.04+1` sobre Ubuntu 24.04. Instaló glibc `2.39-0ubuntu8.13`, ICU `74.2-1ubuntu3.3` y libxml2 `2.9.14+dfsg-1.3ubuntu3.10`. Trivy registró cero críticos y altos en Noble. La imagen Trixie sigue como referencia del Compose principal, con CVE-2026-6653 pendiente. [Solución y digests](SEGURIDAD-IMAGENES.md#candidato-postgresql-de-etapa-7) · [Corrección de Ubuntu](https://ubuntu.com/security/CVE-2026-6653).

Se comprobó UTF-8, proveedor libc, `en_US.utf8`, SCRAM, rol de aplicación sin privilegios elevados, puertos internos sin publicación, 28 migraciones, índices válidos, restricciones comprobadas y la extensión PL/pgSQL. Debian registra colación 2.41 y Noble 2.39. Coincidieron los ordenamientos, los resultados de ILIKE, los caracteres Unicode equivalentes bajo NFC, el conflicto de unicidad de Ñ/ñ y la paginación de la muestra. El trayecto lógico Noble → Trixie → Noble conservó el contenido de las 44 tablas y los tres archivos de fotos y miniaturas en volúmenes nuevos. Transcurrieron 46,5 s. Queda pendiente validar los datos y la configuración de la instalación de destino. [Colaciones PostgreSQL](https://www.postgresql.org/docs/17/collation.html).

La base de ensayo incluyó 100 animales repartidos en dos ganaderías con datos, tres ganaderías visibles de la cuenta principal y una adicional del smoke. Se recuperaron 44 tablas, 100 recibos de alta, 72 pesajes, 18 eventos reproductivos, 31 hechos sanitarios, siete actividades y ocho anuncios. Coincidieron las dos fotos servidas por API, la ficha, el historial, el reporte, los permisos y el recibo exacto tras un reenvío idempotente. El respaldo pesó 185 430 bytes, tardó 3,8 s y se restauró en 11,9 s. Se verificaron el manifiesto, la firma y el cifrado OpenPGP de la copia completa. El descifrado reprodujo el archivo original y rechazó una copia truncada. Los archivos del respaldo quedan en la caché ignorada. [Procedimiento](RESPALDO-Y-RECUPERACION.md).

La prueba k6 empleó 15 s por modo con los mismos datos, HTTPS y Redis del candidato restaurado. Los 480 GET medidos tuvieron cero errores. El inicio de sesión y las lecturas de preparación se excluyen de la tabla.

| Modo | VU | Solicitudes | p50 ms | p95 ms | p99 ms | solicitudes/s |
|---|---:|---:|---:|---:|---:|---:|
| Catálogo | 1 | 15 | 9,30 | 22,84 | 27,68 | 0,99 |
| Catálogo | 5 | 75 | 9,15 | 27,11 | 33,65 | 4,93 |
| Catálogo | 10 | 150 | 8,27 | 24,04 | 31,68 | 9,87 |
| Privado | 1 | 15 | 12,88 | 37,16 | 53,57 | 0,96 |
| Privado | 5 | 75 | 11,61 | 171,46 | 191,25 | 4,74 |
| Privado | 10 | 150 | 7,82 | 15,16 | 31,60 | 9,61 |

La consulta de la primera página sobre la ganadería de 70 animales tardó 0,116 ms en PostgreSQL, con escaneo secuencial y ordenamiento top-N. Ese resultado sirve para el conjunto medido. Una consulta de tres anuncios registró un miss en frío y un hit en caliente. Dio HTTP 200 y la misma huella de IDs antes, durante y después de detener Redis. Son muestras puntuales de continuidad. Maven cubrió además invalidación por pausa, retiro y venta, y moderación. Quedan pendientes las cargas de escritura, sincronización y exportación y el objetivo de 100 VU.

Chromium se ejecutó como usuario sin privilegios en una imagen de laboratorio, con sandbox del navegador y el perfil seccomp documentado por Playwright. El cliente comprobó la huella del certificado HTTPS recibido antes de abrir el navegador. Pasaron el registro, login, atributos de las dos cookies seguras, dashboard, listado, ficha privada, aislamiento, rutas internas, catálogo, foco por Tab y seis anchos emulados de 320 a 1920 px. El Service Worker se activó y Cache Storage quedó libre de respuestas API durante ese recorrido. Se conservaron dos capturas sintéticas. La validación cubre navegador real emulado y se mantienen pendientes la instalación en dispositivos físicos y los recorridos no incluidos en este arnés. [Aislamiento de Chromium](https://playwright.dev/docs/docker).

Lighthouse 13.8.0, Chromium 156 y perfil móvil simulado dieron accesibilidad de 100/100 en portada y login. En rendimiento, portada obtuvo 55 con LCP de 4,60 s, CLS de 0,106 y TBT de 1 484 ms. Login obtuvo 68 con LCP de 4,11 s, CLS de 0 y TBT de 757 ms. El contenedor estaba limitado a 1,2 CPU. Lighthouse detectó 446 ms entre la respuesta inicial y la solicitud de la imagen principal, que ya tiene prioridad alta y se descubre al renderizar React. Una precarga global cargaría esa imagen también en login y las vistas privadas, que comparten el HTML. Se deja pendiente medir una solución acotada a la portada. Son métricas de laboratorio y la puntuación de accesibilidad no acredita conformidad WCAG completa. [Alcance de Lighthouse](https://developer.chrome.com/docs/lighthouse/overview/).

La regresión integral del backend se repitió con PostgreSQL Noble, Redis y Mailpit aislados. Maven verify aprobó 236/236, sin fallos, errores ni omitidas e incluyendo los contratos OpenAPI. Se reutilizan los resultados de Vitest, Jest, Python, TypeScript y build PWA del candidato anterior porque sus fuentes y dependencias quedan iguales en este cierre. El cambio en el arnés y el workflow de ARM64 se comprueba además con validación sintáctica y actionlint.

La sesión AWS queda pendiente. Ejecutar `& "$env:LOCALAPPDATA/Programs/Amazon/AWSCLIV2/aws.exe" login --profile ganadoconecta` y completar la autenticación en el navegador cuando corresponda. Con autorización de solo lectura, comprobar la identidad con `sts get-caller-identity --profile ganadoconecta --region us-east-2` usando el mismo ejecutable. Los identificadores de la cuenta se quedan en el equipo. La publicación, las reglas de red de AWS, el DNS y los servicios de correo e IA siguen fuera de esta sesión.

## Candidato para integración

El Compose principal adopta PostgreSQL 17.12 sobre Ubuntu 24.04 Noble. Requiere `POSTGRES_NOBLE_TAG` y usa el volumen independiente `postgres_noble`. El arranque rechazó un volumen simulado con `PG_VERSION=17` sin marcador. Un volumen vacío se inicializó y reinició con el marcador correcto. Trixie queda para recuperación aislada. El procedimiento de actualización exige restauración lógica y autorización antes de cambiar el tráfico.

La hoja de estilos inicial bajó de 66 828 a 35 397 bytes. El JavaScript inicial pasó de 314 865 a 301 507 bytes al diferir el centro de cuenta. Los estilos de productor, historial, catálogo y acceso offline siguen disponibles en sus rutas y el build PWA incluye los nuevos recursos. Nginx respondió con gzip y caché inmutable para el CSS versionado. GIS, CSP, sesión y Service Worker conservan sus contratos. Pasaron 12 pruebas dirigidas, TypeScript y build.

Lighthouse móvil del cierre anterior registró portada 55 y login 68, con LCP de 4,60 s y 4,11 s respectivamente y accesibilidad de 100/100 en ambas. El ensayo posterior queda condicionado al margen de memoria del equipo. Los cambios verificados de transferencia sirven como evidencia propia.

El frontend AMD64 reconstruido se escaneó por el manifiesto `sha256:cb4acb531a6425652768374b21e41f02cb41855ca6ca79fc84528e78d493e72a`, configuración `sha256:7d4e171a1d7a309fa206fc885a6b3d3befede10f6970e7777041258a64a7d163`. Trivy reportó cero críticos, altos y secretos. Backend, Redis y PostgreSQL Noble conservaron sus imágenes AMD64 verificadas. FastAPI y Ollama quedan fuera del núcleo público inicial.

El informe OCI del PR debe aportar compilación, arranque, restauración aislada, escaneo y SBOM de ARM64 para sus propias imágenes. La integración técnica y la publicación se aprueban por separado.

## Lista de publicación

- [ ] Aprobar revisión exacta, digests, CI, análisis de imágenes y riesgo residual PostgreSQL.
- [ ] Dimensionar infraestructura, verificar crédito, DNS, certificado, renovación y exposición de la ventana.
- [ ] Configurar secretos externos y probar sesiones, membresías, apagado de IA y correo, almacenamiento y restauración.
- [ ] Registrar revisión anterior, verificar compatibilidad de esquema y probar rollback sin perder volúmenes.
- [ ] Confirmar monitor, responsable, horario, respaldo externo y canal de incidentes.
- [ ] Ejecutar pruebas físicas con Android, cámara, red móvil, instalación, teclado virtual y lector de pantalla.
- [ ] Obtener autorización expresa de publicación.
