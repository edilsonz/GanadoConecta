# Tareas — SPEC-08

- [x] CA08-01: persistencia y gestión privada.
- [x] CA08-02/03: catálogo público y proyección autorizada.
- [x] CA08-04: almacenamiento y acceso de fotos.
- [x] Interfaz y pruebas dirigidas.

El 21/11/2026 pasaron 9 pruebas Java (incluyen esquema V15 y dos
escenarios HTTP/PostgreSQL con imágenes sintéticas) y una prueba React de
filtros/paginación. TypeScript correcto.

Para habilitar fotos en desarrollo, crea un directorio privado fuera del
repositorio y define `GANADOCONECTA_FOTOS_DIRECTORIO` en el entorno de Spring.
Sin esa variable el resto del catálogo funciona y la carga devuelve 503.
Se incorporó la caché pública Redis y la revisión transaccional V18–V19 del
catálogo. El [informe del Sprint 2](../../docs/07-sprint-2/README.md) enlaza
las pruebas y el arnés de rendimiento. El proveedor de despliegue queda pendiente.

## Etapa 3 · implementación y pruebas locales

- [x] CA08-05. Búsqueda literal, filtros combinados, total y orden estable. Chrome confirmó paginación de 21 anuncios (20 + 1) y regreso desde la ficha sin perder filtros.
- [x] CA08-06. PDP y galería con cinco fotografías, acceso directo, teclado, Escape y retorno de foco. Se comprobó la proyección autorizada y el estado sin fotografía.
- [x] CA08-07/08. Favoritos del titular tras recarga, aislamiento, selección de hasta tres anuncios y relectura de vigencia. El Service Worker no guardó respuestas de API.
- [x] CA08-09. Edición, vista previa protegida, publicación, pausa, reactivación y retiro. La venta comprobada en Chrome conservó la ficha y ocultó el anuncio y su foto. La integración PostgreSQL cubrió editor, lector, propietario revocado, moderación, CSRF, idempotencia y separación de cuentas.

El 8/12/2026, el arnés aislado completó preparación y recorrido Etapa 3
en Chrome HTTPS. Se comprobaron 320, 390, 768, 1440 y 1920 px sin
desbordamiento horizontal en catálogo y ficha. La galería contiene once
capturas reales; las fotos de muestra son ilustraciones de marca y se
declaran como tales en los anuncios sintéticos. Véase [reproducción y
ubicación de las evidencias](../../tests/e2e/README.md#etapa-3--catálogo-y-pdp).

Backend con PostgreSQL y Redis aislados: 221 aprobadas, cero fallos y una
prueba optativa de Chrome de SPEC-13 omitida. Este total reúne la regresión
y las repeticiones dirigidas con el nombre de base requerido para Redis,
la migración V19→V25 y las pruebas de correo controlado. La integración
principal de catálogo ejecutó ocho pruebas. La regresión frontend obtuvo
264 Vitest y 11 Jest. Tras el ajuste final de galería pasaron nuevamente
15 pruebas dirigidas, TypeScript y build PWA. Vite indicó un fragmento JS
de 516 kB antes de gzip. No se ejecutó Google real ni se envió correo externo.

Medición exploratoria de la API Spring Boot local por loopback. Se lanzaron
dos ráfagas de 100 solicitudes simultáneas mediante Node.js, con cero
errores. La consulta repetida, precalentada y con 19 coincidencias, obtuvo
p95 de 436 ms. Cien consultas nuevas sin coincidencias obtuvieron p95 de
306 ms. Los resultados no representan tráfico sostenido ni un entorno AWS.
Al pausar Redis de la Etapa 3, PostgreSQL devolvió HTTP 200, las mismas 19 coincidencias y los mismos UUID en el mismo orden. Redis volvió a quedar disponible tras reanudarlo.

Los próximos pasos son revisión por el responsable, pruebas en dispositivos
físicos y con lector de pantalla, y evaluación del rendimiento con el volumen
de datos de destino. La recepción de reportes públicos sigue pendiente.

## Cierre visual · 9/12/2026

- Chrome HTTPS aprobó los recorridos de Etapa 3 y SPEC-08 con datos sintéticos. El recorrido de refinamiento comprobó 320, 390, 768, 1024, 1440 y 1920 px, filtros, altura de las tarjetas en móvil, alineación de precios, tabla de dos y tres anuncios, eliminación y limpieza, favoritos con cero a tres anuncios y vista previa sin publicar. Se comprobó el desplazamiento interno del comparador en móvil, sin desbordar la página. En el catálogo móvil se midió un contraste de 6,29:1 o mayor en el título, la ubicación, las etiquetas y el botón de búsqueda.
- Chrome emuló una red lenta y reprodujo las miniaturas visibles antes de completar la decodificación. Se verificaron la espera de decodificación, la imagen vertical ampliada completa, el estado de foto no disponible, el cambio táctil, las flechas, Escape y la devolución del foco al activador.
- El módulo inicial pasó de 516,0 a 308,8 kB (144,3 a 93,6 kB gzip, medición homogénea con Node.js). Se comprobó que Chrome solicita 314,4 kB de JS en Inicio y 336,3 kB al entrar directo al catálogo, incluyendo la biblioteca del Service Worker. El antiguo punto de entrada más esa biblioteca sumaban 521,6 kB. Se mantienen el flujo de consentimiento para actualizar la PWA, la precarga de fragmentos de interfaz y la exclusión de respuestas API de la caché. Se comprobó la actualización de una compilación a otra y la reapertura sin conexión.
- Regresión final: 222 pruebas backend, 265 Vitest, 11 Jest y 8 IA, sin fallos. TypeScript, build PWA, OpenAPI de Spring e IA, configuración Compose de desarrollo y producción, y `git diff --check` verificados. Se ejecutaron las pruebas de caché Redis con PostgreSQL y la integración amplió el control de detalle, fotos, favoritos y comparación tras venta y retiro administrativo. Títulos y descripciones con marcado de muestra se comprobaron como texto en React.
- V25 se comprobó en una instalación limpia y como avance de V24 con identidad, membresía, animal, anuncio y referencia de foto preexistentes. Las bases se crearon separadas de la revisión.
- El arnés OCI ARM64 conserva la comprobación de escritura Redis y usa el prefijo `gc:catalogo:publico:v2:` de esta etapa. También comprueba la secuencia Flyway V1–V25 completa.
- La prueba antes omitida era `ClaveInicialCorreoPostgresIntegrationTest.completaLaPrimeraContrasenaEnChromeConMailpitReal`. Requiere `ETAPA2_CHROME_CLAVE=true`, una base sintética, Mailpit local, Chrome y certificados HTTPS de desarrollo. Se ejecutó y aprobó con Mailpit dedicado y cuentas sintéticas; no prueba autenticación real con Google.
- Ajuste de cierre aprobado el 9/12/2026. «Características» conserva una línea en Chrome HTTPS a 320 y 390 px, con tres anuncios, la columna de atributos fija y desplazamiento limitado a la tabla. Pasaron 4 pruebas focalizadas, TypeScript y build PWA.
- El paquete de revisión `D:\GanadoConecta-Etapa3-UI-Final.zip` contiene 13 PNG de Chrome que se comprobaron individualmente y fueron aprobados por el responsable. Se conserva la colección original como referencia. La medición previa de la API (p95 436/306 ms) es histórica; las consultas y la caché no cambiaron en el refinamiento y no se repitió esa carga. El volumen de producción se evaluará en la Etapa 7.
