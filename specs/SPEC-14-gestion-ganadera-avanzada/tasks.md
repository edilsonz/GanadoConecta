# Tareas SPEC-14

- [x] T01 — Contratos y V26. Verificar instalación nueva y actualización V25. CA01–CA08.
- [x] T02 — Listado filtrado, edición, concurrencia y auditoría. CA01–CA03.
- [x] T03 — Galería privada, límites y ciclo de vida. CA04–CA05.
- [x] T04 — Ruta estable, QR, resumen, árbol y recorridos Chrome. CA05–CA08.
- [x] T05 — Regresión, responsive, mediciones y evidencias sintéticas del entorno local. CA01–CA08.

## Evidencia del entorno aislado

- Chrome real con CDP, HTTPS en `https://127.0.0.1:15191/`, Spring Boot en 18096, PostgreSQL en 15447 y Redis en 16386. El arnés genera cuentas y animales sintéticos. Reusa las imágenes de marca generadas con ChatGPT como muestras de carga.
- Ocho recorridos agrupados aprobados. Incluyen inicio de sesión, listado y paginación filtrados, edición persistente y conflicto de versión en dos sesiones, galería con cambio de principal y retiro, QR y rechazo de una cuenta ajena, historiales, parentescos y navegación Atrás, catálogo público y desconexión emulada.
- Chrome comprobó 320, 390, 768, 1024, 1440 y 1920 px sin desbordamiento horizontal en el recorrido y confirmó el foco con flecha derecha. La galería final contiene 13 capturas PNG de datos sintéticos. El QR se decodificó con ZXing en una prueba HTTP. La cámara física y el lector de pantalla quedan pendientes.
- Maven verify con PostgreSQL y Redis: 220 aprobadas, 0 fallos y 5 omitidas por configuración. La migración V25→V26 se comprobó por separado. El límite de cinco fotos se verificó en una ejecución HTTP dirigida posterior.
- La regresión Vitest del primer bloque dio 265 aprobadas. Los ajustes posteriores se comprobaron con 58 pruebas dirigidas, que incluyen tres casos nuevos, y 16 verificaciones del último cambio de ruta. Los subconjuntos se solapan. Jest dio 11 aprobadas y Python, 8. TypeScript, build PWA, OpenAPI de Spring y FastAPI, y configuración de Compose de desarrollo y producción se verificaron.
- V26 se aplicó desde una instalación vacía. La prueba aislada desde V25 conservó la cuenta, la membresía, el animal, una fotografía comercial y el pesaje. V1–V25 permanecen intactas.
- En una consulta pequeña sobre datos sintéticos, PostgreSQL usó los índices de listado, foto principal y pesajes. La ejecución medida fue de 0,473 ms. El tamaño del JavaScript inicial fue de 314,90 kB, 96,23 kB gzip. El módulo de ganaderías conserva su carga diferida. La medición local no constituye una prueba de carga.

### Reproducir la revisión

Desde el worktree de Etapa 4, con los contenedores existentes `gc-etapa4-pg` y `gc-etapa4-redis` saludables, el JAR empaquetado y el build PWA disponible:

```powershell
.\tests\e2e\iniciar-ganado-etapa4.ps1 -ApiDocs
$env:GC_E2E_CERT = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets/vite-local.crt'
node tests/e2e/ganado-etapa4-chrome.mjs
```

El arnés registra las comprobaciones en `.cache/etapa4-local/galeria/resultado.json`. El flag `--complementos` ejecuta además lector y revocación mediante invitación real, registro de peso desde el formulario con actualización del gráfico y separación entre fotos privadas y comerciales después de retirar una foto privada. `--solo-fotos` ejecuta únicamente la comprobación comercial después de preparar los datos sintéticos. Se detectó y corrigió el listado de ganaderías desactualizado al abrir una ficha después de aceptar una membresía. Las operaciones nuevas necesitan conexión y no cambian los datos de IndexedDB.

## Cierre técnico del 11 de diciembre de 2026

- Maven `verify` con PostgreSQL y Redis aislados terminó con **225 aprobadas, 0 fallos y 0 omitidas**. Vitest dio 268 aprobadas, Jest 11 y Python 8. Pasaron TypeScript, build PWA, validación de OpenAPI de Spring y FastAPI y configuración Docker Compose de desarrollo y producción.
- Los entornos auxiliares usaron la base Postgres `ganadoconecta_e2e_etapa2_e41411`, Mailpit limitado a loopback y destinatarios `.invalid`. La migración usó la base vacía `ganadoconecta_etapa2_migracion_e41411`. No hubo verificación con Google real ni correo externo.
- Las cinco pruebas antes omitidas se ejecutaron con sus condiciones originales.

| Prueba | Condición que faltaba y entorno usado | Resultado |
|---|---|---|
| `autorizaSoloDesdeLaSesionOriginalYGuardaLaPrimeraClaveConRevocacionCompleta` | Nombre de PostgreSQL de identidad, flag de integración y Mailpit SMTP 11025 y API 18025. Verificador de Google de ensayo | Aprobada |
| `completaLaPrimeraContrasenaEnChromeConMailpitReal` | Las condiciones anteriores más `ETAPA2_CHROME_CLAVE=true`, Chrome, Vite HTTPS 15186 y certificados locales. Identidad externa sintética | Aprobada |
| `conservaIdentidadMembresiaYAnimalAlActualizarDesdeV19` | `ETAPA2_MIGRACION_URL` para una base vacía que cumpla el patrón acordado. Instalación en V19 y avance hasta V26 | Aprobada |
| `protegeLaColaYRecuperaFallosSmtpSinEnviarPorInternet` | Nombre de PostgreSQL de identidad y flag de integración. Servidor SMTP de ensayo en loopback | Aprobada |
| `fallaEnAusenciaDeStarttlsYClasificaCredencialesInvalidas` | Nombre de PostgreSQL de identidad que habilita la clase. Servidor SMTP de ensayo en loopback | Aprobada |

El bundle de entrada mantiene 314,90 kB y 96,23 kB gzip. El árbol forma parte del módulo privado de ganaderías y usa CSS sin dependencias nuevas. El escaneo con cámara física y la validación con lector de pantalla siguen pendientes.

### Evidencia de Chrome y seguridad

- Chrome HTTPS comprobó búsqueda, cursor, retorno a los filtros, resolución de URL directa, conflicto de dos sesiones y comparación con la versión del servidor sin pérdida del borrador. Validó el árbol con navegación a familiares, la descarga PNG del QR, el PDF en modo de impresión y la galería con Escape y devolución del foco.
- Una cuenta administrativa sintética sin membresía obtuvo 403 al solicitar fichas privadas, fotos, historiales o edición y 404 para el localizador y el QR. El propietario y el editor pudieron editar. El lector consultó sin acceso de escritura y, tras revocar su membresía, dejó de poder abrir la ficha.
- La prueba concurrente recibió una aceptación y un conflicto al intentar añadir dos fotos para el último espacio disponible. Se verificó `Cache-Control: no-store` y ausencia de la foto privada en Cache Storage. Retirar una foto privada conservó la imagen comercial. La modificación de la raza se reflejó en la proyección pública después de una lectura anterior con Redis activo.
- A 320, 390 y 768 px el arnés esperó la foto decodificada antes de capturar. El arnés anterior solo esperaba los elementos `img` ya presentes, por lo que podía capturar el marcador mientras la petición seguía pendiente. No se observó un error de carga específico de 320 px. Se comprobó ausencia de desbordamiento horizontal a 320, 390, 768, 1024, 1440 y 1920 px.
- La colección de cierre tiene 13 PNG en `D:\GanadoConecta-Etapa4-UI-Final.zip`. Las capturas usan registros sintéticos. El ZIP original sigue disponible. La regresión Vitest general se complementó con 50 pruebas dirigidas tras ajustar el último cambio de navegación.

### Validación previa al PR

La revisión visual aprobó las trece capturas del ZIP local `D:\GanadoConecta-Etapa4-UI-Final.zip`. En el último ajuste se igualaron los nodos de madre y padre, se unificó la presentación de las fechas de la ficha con `es-PE` y se añadió una señal de desplazamiento a las pestañas cuando el contenido supera su ancho. El lenguaje clínico, la fecha de negocio y los contratos ISO se conservan.

La regresión integral de referencia suma 512 pruebas (225 backend, 268 Vitest, 11 Jest y 8 Python) y trece grupos de comprobaciones en Chrome. Los refinamientos se cubren con 72 pruebas focalizadas, que se solapan con la regresión, además de TypeScript y el build PWA. Chrome HTTPS verificó los nodos, las fechas y la navegación de pestañas a 320, 390, 768 y 1440 px. El JavaScript inicial pasa de 314,90 kB y 96,23 kB gzip a 314,90 kB y 96,22 kB gzip. La carga del módulo de ganaderías sigue diferida.

El control OCI ARM64 exige la aplicación correcta de Flyway V1–V26. El QR usa `com.google.zxing:core:3.5.4` con licencia Apache 2.0 y sin dependencias transitivas de ejecución. La decodificación se usa en pruebas con el PNG generado por el propio backend.

Quedan pendientes la cámara física, el lector de pantalla, la validación en dispositivos físicos, el rendimiento con volumen de producción y la comprobación del mismo UUID con Google real después de establecer la primera contraseña. Chrome con tamaños emulados y las identidades sintéticas conservan su alcance de ensayo.
