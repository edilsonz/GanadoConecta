# Cierre de seguridad de las imágenes de producción

Evaluación del 30 de noviembre de 2026 para `linux/amd64`. El escaneo usa Trivy 0.76.2 y la misma base del ensayo inicial para comparar resultados. Se escanearon por digest únicamente las cuatro imágenes que cambiaron. Los IDs de Spring Boot y Ollama permanecieron iguales. No se aplicaron exclusiones ni reglas de supresión. Los números cuentan coincidencias por paquete. El [ensayo inicial](VALIDACION.md) conserva los resultados anteriores.

| Servicio | Versión efectiva y base | Digest `sha256` | Críticas antes → después | Altas antes → después |
|---|---|---|---:|---:|
| Nginx | 1.30.8, Alpine 3.24.4 | `edf2d5804ade075d0ca23d376456d84bd9cb5e7f983a24e10c6dbfc5cdb602a6` | 1 → 0 | 63 → 0 |
| Spring Boot | 4.0.10, Temurin 21 LTS | `646e1306df774d74612b12982d284f0ae39770bd858f198fbb2d397f470e11fc` | 0 → 0 | 0 → 0 |
| PostgreSQL y respaldo | 17.12, Debian 13 Trixie, gosu 1.20 compilado con Go 1.26.11 | `0b8f8afd7c2be5f08751c14909af48cce7fa12a0940d80102bef9710f4df8f14` | 2 → 1 | 155 → 71 |
| Redis | 8.4.6, Alpine 3.22.6 | `68ba8e63b355010056e5e0e5f6524150a53d7ec5d7bad5c4c6644f3dd9dc7cd4` | 0 → 0 | 5 → 0 |
| FastAPI | Python 3.14.5, Debian 13 Trixie Slim | `79118c4856127b5eefbf344b95c4f084afd4e98453b4dbc65f0b59a9884d91e0` | 7 → 0 | 61 → 53 |
| Ollama | 0.40.17, Ubuntu 24.04 | `ccc42bcd3d5fcf7ab0d532b300382154e1a4da56fc666bdb313b78ebdd912754` | 0 → 0 | 1 → 1 |

Los cuatro reescaneos no señalaron secretos. PostgreSQL elimina la clave y el certificado de ejemplo `snakeoil` del sistema de archivos efectivo de la imagen. Los secretos de despliegue se montan durante la ejecución. Los archivos crudos de Trivy quedan en la caché local ignorada.

## Avisos críticos revisados

| CVE y paquete | Condición del aviso y resultado |
|---|---|
| CVE-2026-111497, `brotli-libs` | Afecta a consumidores que decodifican Brotli no confiable. Nginx parte de una imagen oficial actualizada e instala los parches Alpine, incluido `1.2.1-r0`. El nuevo digest queda sin avisos críticos ni altos. [Seguimiento de Alpine](https://security.alpinelinux.org/vuln/CVE-2026-111497) |
| CVE-2025-68121, Go `crypto/tls` en `gosu` | Afecta la validación de certificados al reanudar sesiones TLS en configuraciones afectadas. `gosu` se usa para reducir privilegios locales. Se recompiló la fuente oficial 1.20 con Go 1.26.11, posterior a la corrección en Go 1.26.0. El aviso desapareció. [Aviso oficial de Go](https://pkg.go.dev/vuln/GO-2026-4337) · [Fuente oficial de gosu](https://github.com/tianon/gosu/releases/tag/1.20) |
| CVE-2026-6653, `libxml2` | Requiere que un consumidor procese XML preparado por un atacante. Queda en la versión Debian Trixie instalada. Debian registra la corrección desde `2.14.5+dfsg-0.1` en inestable y mantiene Trixie como vulnerable. El backend usa JSON y la revisión no encontró SQL de XML o XPath en sus módulos. PostgreSQL queda en red privada con SCRAM. Mantener restringidos los accesos SQL. Persiste el riesgo si un actor con acceso SQL alcanza el procesamiento XML. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2026-6653) |
| CVE-2026-33845 y CVE-2026-42010, GnuTLS | Afectan al procesamiento DTLS y a la verificación de nombres de usuario en PSK, respectivamente. Trixie corrige ambos desde `3.8.9-3+deb13u4`. La API de inferencia usa HTTP interno. Ambos avisos desaparecieron. [CVE-2026-33845](https://security-tracker.debian.org/tracker/CVE-2026-33845) · [CVE-2026-42010](https://security-tracker.debian.org/tracker/CVE-2026-42010) |
| CVE-2026-13221, CVE-2026-42496 y CVE-2026-8376, `perl-base` | Afectan el procesamiento de expresiones regulares, archivos TAR con enlaces y determinadas compilaciones de 32 bits, respectivamente. FastAPI no ejecuta Perl en su flujo de solicitudes. Los parches Trixie eliminaron los tres avisos. [DSA y seguimiento de Perl](https://security-tracker.debian.org/tracker/source-package/perl) |
| CVE-2025-7458, `libsqlite3-0` | Afecta a consumidores que procesan determinadas consultas en SQLite. FastAPI no usa SQLite como almacén. Trixie distribuye `3.46.1-7+deb13u2` corregido y el aviso desapareció. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2025-7458) |
| CVE-2023-45853, reporte de `zlib1g` | El defecto corresponde al código contrib de MiniZip que procesa determinados datos de escritura ZIP. Debian indica que Bookworm no construye ese componente desde ese paquete. El aviso tampoco se reproduce en la nueva imagen Trixie. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2023-45853) |

Se mantuvo PostgreSQL 17.12 en Debian Trixie para preservar glibc y las colaciones. La variante oficial Alpine es más reducida. Una transición glibc/musl requiere un respaldo lógico, restauración aislada y comprobación de colaciones e índices antes de adoptarla. También se evaluó mantener FastAPI en Bookworm, que conserva el aviso de SQLite. Trixie Slim conserva Python 3.14.5 y el contrato actual. [Imágenes oficiales de PostgreSQL](https://github.com/docker-library/official-images/blob/master/library/postgres) · [Colaciones de PostgreSQL 17](https://www.postgresql.org/docs/17/collation.html)

## Avisos altos residuales

Los escaneos de PostgreSQL y FastAPI no indicaron una versión corregida para sus avisos altos en las bases instaladas. Varias coincidencias corresponden a paquetes binarios de una misma fuente Debian.

| Paquetes y CVE representativos | Aplicabilidad y mitigación |
|---|---|
| `util-linux` y derivados, CVE-2026-76642, CVE-2026-78408, CVE-2026-78409 y CVE-2026-78410. `libacl1`, CVE-2026-54369. | Los avisos se relacionan con herramientas privilegiadas de montaje, espacios de nombres o ACL. Los contenedores carecen de modo privilegiado y acceso al socket Docker. FastAPI se ejecuta sin root, con sistema de archivos de solo lectura y sin privilegios nuevos. PostgreSQL cambia al usuario de servicio en su arranque. Restringir el acceso administrativo al host y a los contenedores. |
| NCurses CVE-2025-69720, systemd-homed CVE-2026-16742, Perl Archive::Tar CVE-2026-9538 y GnuPG TPM CVE-2026-24882. | Requieren uso de terminales, gestión de hogares, procesamiento de archivos TAR o el daemon TPM afectado. Esos programas no forman parte de los recorridos HTTP de GanadoConecta. El respaldo procesa archivos administrados y con suma de comprobación. Restringir sus entradas al almacén de copias autorizado. |
| SQLite CVE-2026-119373, CVE-2026-119374 y CVE-2026-119379. OpenSSL CVE-2026-107494 y CVE-2026-124709. | Los avisos corresponden a índices FTS5, conjuntos de cambios SQLite o flujos QUIC. El almacenamiento de negocio usa PostgreSQL. El proxy termina HTTPS y las conexiones de los servicios internos no usan QUIC. Mantener la segmentación de redes. |
| `libxml2` CVE-2026-74860, CVE-2026-86138, CVE-2026-86140, CVE-2026-86142, CVE-2026-86143 y CVE-2026-86144. | Solo PostgreSQL arrastra estos avisos en el escaneo. Revisar cualquier futura ruta que incorpore XML, XPointer o bindings antes de exponerla. El riesgo se conserva junto con CVE-2026-6653 hasta disponer de una base actualizada o evaluar una alternativa compatible. |
| Ollama, CVE-2026-78661 en `golang.org/x/net` 0.61.0. | El aviso afecta al procesamiento de HTML no confiable, con corrección en 0.62.0. La versión oficial 0.40.19 revisada aún declara 0.61.0. Ollama sigue en loopback de su espacio de red compartido y la IA se mantiene desactivada. [Historial de módulos de Ollama](https://github.com/ollama/ollama/blob/v0.40.19/go.mod) |

## Pruebas dirigidas y decisión

- El proyecto sintético recuperado inició con las imágenes nuevas. Coincidieron los recuentos y huellas de animales, pesos y anuncios, las 19 migraciones Flyway y la colación `en_US.utf8` de glibc 2.41. La cuenta, ficha, catálogo público y huella SHA-256 de la fotografía funcionaron por HTTPS.
- El rollback recreó frontend y backend y conservó los IDs de los contenedores PostgreSQL y Redis. `pg_restore` 17.12 leyó la copia anterior. El ensayo quedó detenido con su volumen y datos intactos.
- FastAPI pasó sus 8 pruebas dentro de la imagen nueva. `pip check` no encontró dependencias incompatibles. Qwen3 sigue pendiente del servidor definitivo.
- La configuración de integración conserva Temurin 21 y el lanzador Maven con Spring Boot 4. Se conservaron los resultados de las 469 pruebas previas y no se repitieron localmente las suites de aplicación ajenas a estos cambios.

Las pruebas dirigidas respaldan versionar la preparación en `develop`. La apertura a producción requiere resolver o aceptar explícitamente el riesgo residual de `libxml2` en PostgreSQL y verificar el servidor real, sus secretos, TLS, copias y recursos. Mantener `IA_ACTIVA=false` hasta reevaluar las imágenes opcionales y validar el modelo en ese servidor. Consultar los [comandos de Linux](README.md).

## PostgreSQL en OCI ARM64

La imagen oficial PostgreSQL 17.12 Trixie tiene manifiesto `linux/arm64`. La imagen de ensayo instala `libxml2:arm64` `2.12.7+dfsg+really2.9.14-2.1+deb13u3`. Debian continúa marcando Trixie como vulnerable a CVE-2026-6653. La corrección de Debian inestable parte de `2.14.5+dfsg-0.1`. Usar ARM64 conserva el riesgo en esa distribución. Se mantiene la red privada con SCRAM, el control del acceso SQL y el flujo de datos JSON descritos arriba. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2026-6653)

Se examinó también la alternativa oficial `postgres:17.12-alpine3.24` para ARM64, digest `sha256:e5f8ac607c7d44a0da3a42712a3e978b75fb1757e9f3e1488cd0cca4dbec76e9`. PostgreSQL 17.12 ejecutó en `aarch64`, utiliza `libxml2.so.2` y el inventario comprobado contiene `libxml2 2.13.9-r2`. Esa versión es posterior al arreglo upstream de la rama afectada. La consulta dirigida con Trivy 0.76.2 sobre el inventario APK de ese digest devolvió cero coincidencias para ese CVE. El resultado cubre ese aviso y deja pendiente el análisis de otros riesgos del candidato. [Corrección upstream referida por Debian](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Variantes oficiales de PostgreSQL](https://github.com/docker-library/docs/blob/master/postgres/README.md)

### Evaluación multicloud del 1 de diciembre de 2026

Se usaron contenedores aislados, una copia sintética de PostgreSQL y fotografías, y Docker Desktop con ARM64 emulado. El Compose de producción conserva PostgreSQL 17.12 Trixie para AMD64 y ARM64.

| Comprobación | Trixie de referencia | Alpine 3.24 en AMD64 y ARM64 |
| --- | --- | --- |
| Restauración con el procedimiento de producción | Verifica las sumas y restaura la base y las fotografías. | El cliente de la propia imagen falla en `sha256sum --check --strict` de BusyBox. Con el cliente Trixie, la copia lógica y los archivos se restauran y ambas sumas coinciden. |
| Datos, índices y extensiones | 2 animales, 2 pesajes, 1 anuncio, 80 índices válidos y la extensión `plpgsql 1.0`. | Coinciden recuentos, huellas de las filas y de las definiciones de índices. Los 80 índices se reconstruyen válidos y la extensión coincide. |
| Flyway | Las versiones V1–V19 están aplicadas correctamente en la copia. | Coinciden los 19 registros exitosos de Flyway tras la restauración. |
| Fotografías | El respaldo pasó el control SHA-256. | La foto restaurada conserva el SHA-256 esperado en ambas arquitecturas. |
| Colación y orden | `en_US.utf8` con glibc 2.41. Para `ORDER BY lower(nombre), nombre COLLATE "C"`, `Águila` precede a `Zulu`. | Conserva el nombre de locale con musl, sin versión de colación reportada. `Zulu` precede a `Águila`. La normalización a minúsculas del conjunto probado y la igualdad del arete `Ñ-01` coinciden. |

El cambio de precedencia afecta a consultas existentes que ordenan nombres de ganaderías y descendencia. Un índice válido puede seguir produciendo un orden distinto. El cambio requeriría una decisión explícita de colación, una solución para las utilidades de respaldo y nuevas pruebas sobre el candidato corregido. [Colaciones de PostgreSQL 17](https://www.postgresql.org/docs/17/collation.html)

Se escanearon las dos imágenes oficiales seleccionadas por digest con Trivy 0.76.2 y la base de vulnerabilidades del 30 de noviembre de 2026 (hora de Lima). En ambas hubo 0 coincidencias para `CVE-2026-6653`, 1 hallazgo crítico y 32 altos. El crítico es `CVE-2025-68121` en la biblioteca estándar de Go 1.24.6 incorporada a `gosu`. Su presencia en el inventario requiere revisión de aplicabilidad antes de considerar esa variante.

| Plataforma | Digest oficial de `postgres:17.12-alpine3.24` |
| --- | --- |
| `linux/amd64` | `sha256:e80acae3f1109e8e4533618b594918936f2858c63afc7204c4773148a673add8` |
| `linux/arm64` | `sha256:e5f8ac607c7d44a0da3a42712a3e978b75fb1757e9f3e1488cd0cca4dbec76e9` |

Para el servidor definitivo, registrar los IDs de las imágenes aprobadas, mantener PostgreSQL en la red privada, limitar el acceso SQL y resolver o aceptar el riesgo residual de Trixie antes de publicar. [Procedimiento EC2](AWS-EC2.md) · [Perfil OCI ARM64](OCI-ARM64.md)

## Candidato PostgreSQL de Etapa 7

Debian conserva CVE-2026-6653 en Trixie y marca ese aviso sin actualización específica. PGDG entrega PostgreSQL 17 sobre Ubuntu Noble mediante un repositorio APT firmado, con paquetes para AMD64 y ARM64. Ubuntu corrige el aviso en libxml2 `2.9.14+dfsg-1.3ubuntu3.8` o posterior. El Dockerfile alternativo fija el índice OCI de Ubuntu, verifica la huella SHA-256 de la clave pública del repositorio y exige la versión corregida de libxml2. Solo reutiliza el inicializador de la imagen oficial de PostgreSQL y el binario gosu ya aprobado. Los paquetes de ejecución se resuelven desde Noble y PGDG. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Ubuntu](https://ubuntu.com/security/CVE-2026-6653) · [PostgreSQL PGDG](https://www.postgresql.org/download/linux/ubuntu/).

Trivy 0.76.2 escaneó el archivo OCI AMD64 del candidato con la base del 12 de diciembre de 2026 a las 20:11 de Lima. PostgreSQL 17.12 Noble obtuvo 0 críticos, 0 altos, 62 moderados, 10 bajos y 6 de severidad desconocida. CVE-2026-6653 no aparece. La referencia Trixie tenía 1 crítico y 75 altos. Agrupar las coincidencias de Trixie por paquete fuente evita contar los distintos binarios de util-linux, libxml2 y OpenSSL como fallos independientes. El procesamiento XML requiere una ruta que invoque la biblioteca. Los avisos de herramientas de montaje se mitigan con contenedores sin privilegios elevados. Los paquetes presentes y los datos de seguridad del proveedor siguen siendo necesarios para juzgar cada aviso residual.

| Identidad OCI AMD64 de Noble | SHA-256 |
|---|---|
| Configuración | `b58e73d38b6f7ebd656a3fc3745484c6cf55e9e2323e2ef7d7fdffca127ec464` |
| Manifiesto AMD64 | `cacec0e73bd4a731304d0251be5ba7e3b9fad94ee8ecd476abb5f6af2312aa2f` |
| Índice local de BuildKit con atestación | `ab739c7cd9a0b3927fcd8388a4820dd4daffba01afc97a51857f49f0d1d0a934` |

El índice local de BuildKit contiene el manifiesto AMD64 y su atestación. No existe digest registrado de esta construcción ni imagen ARM64 ejecutada con este cambio. El procedimiento de CI usa un runner ARM64 nativo para arrancar y exportar el candidato, comprobar Flyway, SCRAM, redes, HTTPS y exportaciones, y adjuntar el análisis y SBOM.

El Compose principal selecciona `ganadoconecta/postgres-noble` con `POSTGRES_NOBLE_TAG` obligatorio y el volumen `postgres_noble`. El arranque rechaza una base sin marcador de inicialización Noble, una imagen de otra distribución o una versión de libxml2 anterior a la corrección. Trixie queda para recuperación histórica mediante el checkout anterior o el Dockerfile separado `postgres.trixie.Dockerfile`, en un proyecto aislado. La sustitución de volumen exige [restauración lógica](RESPALDO-Y-RECUPERACION.md#migración-lógica-desde-trixie-a-noble), la validación ARM64 del PR y autorización de publicación.
