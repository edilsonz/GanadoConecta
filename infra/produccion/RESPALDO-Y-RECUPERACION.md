# Respaldo, restauración y rollback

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

3. Verificar login, listado, fotos y `/api/health`. Actualizar `RELEASE_TAG` del archivo de entorno antes de la siguiente operación. Conservar `DATA_TAG` para mantener la versión instalada de PostgreSQL, Redis y respaldo. Cuando no exista compatibilidad de esquema, usar el procedimiento de restauración aislada con la copia previa y las imágenes anteriores. Mantener los volúmenes originales hasta verificar la recuperación y aprobar el cambio de tráfico. Flyway queda configurado con `clean-disabled: true`.
