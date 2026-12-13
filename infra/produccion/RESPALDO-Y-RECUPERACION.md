# Respaldo, restauración y rollback

El formato 2 agrega `versiones.txt` con fecha UTC, versión del servidor y versiones Flyway. La restauración exige un manifiesto con una suma por cada archivo esperado. Los respaldos previos siguen admitidos cuando contienen sus dos sumas y carecen de metadatos. El archivo cifrado externo debe conservar el manifiesto y los metadatos presentes. [Custodia, ensayo y RPO/RTO propuestos](ETAPA-7.md#recuperación-y-operación).

El ensayo representativo de Etapa 7 usó `operar.sh` con el Compose PostgreSQL Noble en dos proyectos de laboratorio. Comparó 44 tablas y verificó por API inicio de sesión, roles, reporte, archivos privados y públicos y reenvío con el recibo original. Un ensayo adicional comprobó la transición lógica Noble → Trixie → Noble con el mismo conjunto en volúmenes independientes. Usa un respaldo de la instalación de destino y un volumen nuevo para ensayar cualquier futura transición de producción. [Resultados](ETAPA-7.md#cierre-del-candidato-amd64).

PostgreSQL y los archivos de fotografías constituyen un conjunto. Redis se reconstruye a partir de PostgreSQL. El volumen de modelos es reproducible con el identificador documentado en la [guía de despliegue](README.md). Custodiar los secretos JWT, TLS, base de datos y Redis por separado. Definir RPO y RTO con el responsable del despliegue y medirlos en el tamaño real de la base.

En OCI ejecutar `operar.sh` y Compose con los dos archivos del [perfil ARM64](OCI-ARM64.md). Pasar a ARM64 mediante respaldo lógico y restauración, conservando los volúmenes de origen.

## Respaldo consistente

Programar una ventana de mantenimiento. Dejar PostgreSQL activo y suspender escritores ajenos a la aplicación durante el respaldo. Verificar espacio y acceso al directorio de copias. Ejecutar desde el repositorio:

```sh
sh infra/produccion/operar.sh /srv/ganadoconecta/produccion.env ganadoconecta guardar copia-AAAAMMDD-HHMM
```

El script pausa el backend si está activo, ejecuta `pg_dump` lógico y empaqueta las fotografías. Verifica que ambos comandos terminen antes de publicar el directorio de la copia con `SHA256SUMS`. Reinicia el backend al salir si estaba activo. Comprobar `/api/health` al finalizar. Si el proceso del host fue interrumpido a la fuerza, revisar el estado y levantar el backend con Compose antes de reabrir el tráfico. Cifrar la copia fuera del servidor, mantener control de acceso y verificar periódicamente las sumas y la restauración. El checksum detecta corrupción, mientras que la autenticidad debe garantizarla el almacén de copias cifrado y autenticado.

## Restauración aislada

Preparar un archivo de entorno distinto con `PUBLIC_BIND=127.0.0.1`, un puerto libre, secretos de ensayo y acceso al mismo directorio de copias. Usar un nombre de proyecto nuevo terminado en `-restauracion`, sin montar volúmenes de la aplicación habitual ni publicar PostgreSQL. La aplicación destino debe permanecer detenida hasta concluir la restauración.

```sh
sh infra/produccion/operar.sh /srv/ganadoconecta/restauracion.env ganadoconecta-restauracion recuperar copia-AAAAMMDD-HHMM CONFIRMO_DESTINO_AISLADO
docker compose --env-file /srv/ganadoconecta/restauracion.env -f infra/produccion/compose.yaml -p ganadoconecta-restauracion up -d --wait postgres redis backend frontend
```

El script comprueba los hashes y exige base y volumen de fotos vacíos. Aplica el dump en una sola transacción y luego incorpora las fotografías extraídas. Si una etapa falla, conservar el respaldo y los volúmenes para diagnóstico y usar otro proyecto vacío para el siguiente intento. Comparar filas y referencias de fotos, abrir una foto de muestra y verificar los flujos principales. Antes de un reemplazo real, documentar y aprobar el punto de recuperación, la pérdida de escrituras posterior a la copia y el cambio de tráfico.

## Rollback de código y recuperación de datos

1. Conservar la etiqueta y los identificadores de imágenes de la última publicación válida. Tomar un respaldo consistente antes de actualizar. Registrar la versión de Flyway previamente aplicada y comprobar la compatibilidad de la aplicación anterior con las migraciones presentes antes de revertir.
2. Si la versión anterior es compatible, comprobar primero que PostgreSQL y Redis están activos. Ejecutar el comando con la etiqueta de aplicación anterior. Solo recrea backend y frontend y espera sus sondas. Si se actualizó el adaptador de IA, aplicar con Compose la etiqueta anterior también a `ia`, comprobar su compatibilidad o desactivar IA durante la recuperación.

   ```sh
   sh infra/produccion/operar.sh /srv/ganadoconecta/produccion.env ganadoconecta rollback ETIQUETA_ANTERIOR CONFIRMO_ESQUEMA_COMPATIBLE
   ```

3. Verificar login, listado, fotos y `/api/health`. Actualizar `RELEASE_TAG` y conservar `DATA_TAG` y `POSTGRES_NOBLE_TAG`. Cuando no exista compatibilidad de esquema, usar el procedimiento de restauración aislada con la copia previa y las imágenes anteriores compatibles y corregidas. Mantener los volúmenes originales hasta verificar la recuperación y aprobar el cambio de tráfico. Flyway queda configurado con `clean-disabled: true`. La recuperación con Trixie queda restringida a un entorno aislado sin publicación HTTPS.

## Migración lógica desde Trixie a Noble

1. Conservar el checkout y el Compose de la instalación Trixie, que conocen el nombre de su volumen. Durante una ventana aprobada, usar `operar.sh guardar` de esa revisión para capturar PostgreSQL y fotos. Verificar el manifiesto y conservar una copia cifrada. Registrar la versión, colación y extensiones del origen.
2. Preparar `noble-restauracion.env` con `POSTGRES_NOBLE_TAG` aprobado, secretos de ensayo y `PUBLIC_BIND=127.0.0.1`. Desde la revisión Noble, restaurar el dump lógico con un nombre de proyecto nuevo. El marcador se crea al inicializar el volumen vacío. Dejar que el inicializador lo genere.

   ```sh
   sh infra/produccion/operar.sh /srv/ganadoconecta/noble-restauracion.env ganadoconecta-noble-restauracion recuperar copia-AAAAMMDD-HHMM CONFIRMO_DESTINO_AISLADO
   ```

3. Verificar Flyway V1–V28, colaciones efectivas, orden de nombres, unicidad, índices válidos, huellas de las fotos, login, permisos, reportes y recibos. En el destino queda la versión de colación de Noble. Repetir estas verificaciones con la copia definitiva y mantener el volumen Trixie fuera del montaje.
4. Cuando se apruebe la publicación, congelar escrituras antes de la última copia, repetir el procedimiento en volúmenes nuevos y autorizar el cambio de tráfico después de validar los datos. Si falla, conservar el destino y el origen y mantener cerrada la exposición. Para rollback público usar una versión corregida compatible con Noble.
