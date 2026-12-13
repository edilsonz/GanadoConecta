# Tareas — SPEC-11

- [x] CA11-01 Agregaciones y filtros inclusivos sin dobles conteos.
- [x] CA11-02 Autorización y aislamiento.
- [x] CA11-03 Vista responsiva y gráfica/tabla de pesajes.
- [x] Pruebas dirigidas y evidencia.
- [x] [Validación funcional final en Chrome](../../tests/e2e/evidencia/validacion-spec-10-11.md). Límites de fechas, conteos, aislamiento, revocación, gráfica y estados vacíos comprobados con datos sintéticos y PostgreSQL.

## Evidencia conjunta

- **PostgreSQL 17.12 aislado, Flyway V1–V17.** 38 pruebas aprobadas en la regresión dirigida final, sin fallos ni omisiones. Incluye 4 pruebas de reportes con límites de fecha, campaña de atención parcial, partos/crías, variaciones de peso, roles vigentes, revocación y aislamiento.
- **Frontend.** 240 pruebas aprobadas en 36 archivos. TypeScript y build PWA correctos.
- **Chrome headless por HTTPS.** Bases separadas para integración y navegador, datos sintéticos, Spring Boot y PostgreSQL reales. A 1440, 768 y 360 px se verificaron administración, entrada a moderación con su permiso propio, reportes, filtro de animal, gráfica y variación de +15 kg. La cuenta común obtuvo HTTP 403 y el enlace administrativo quedó oculto. PostgreSQL registró seis auditorías de las consultas en navegador. Las capturas locales están en `.cache/spec1011-browser/`.

Para revisar en Chrome, prepara el [entorno HTTPS aislado](../../tests/e2e/README.md),
crea una ganadería y un animal sintéticos y registra eventos y dos pesajes.
En la ganadería abre «Reportes», consulta un período inclusivo, selecciona
el animal y compara los resultados con su ficha. El rango inicial abarca
los últimos 30 días de Lima. Quedan pendientes la prueba con lectores de pantalla
y las mediciones de escala sobre un volumen representativo.


## Incremento de la Etapa 5

- [x] Consolidar inventario, agregados sanitarios, reproductivos, productivos y de actividades sobre PostgreSQL.
- [x] Integrar PDF y XLSX, fechas y kilos, y verificar ambos formatos en una descarga real desde Chrome HTTPS. La integración valida aislamiento por membresía y que Excel mantenga como texto entradas que parezcan fórmulas.
- [ ] Evaluar rendimiento con el volumen esperado de producción.

### Evidencia consolidada de la Etapa 5

- Java: 228 comprobaciones aprobadas de 229 casos distintos entre la regresión y los reintentos dirigidos. La primera ejecución de `verify` detectó tres fallos de OpenAPI por metadatos incompletos; se corrigieron y la suite dirigida de contratos aprobó sus cuatro casos. Se omitió únicamente el arnés opcional de Chrome para primera contraseña de Etapa 2. Se comprobó PostgreSQL 17.12, Redis 8.4.6, Mailpit local y Flyway desde una base vacía y desde V26. La prueba concurrente deja un administrador activo y una sola entrada de auditoría al recibir dos revocaciones simultáneas.
- Frontend: 271 Vitest y 11 Jest en la regresión. Después de los ajustes de agenda y descarga se repitieron 55 casos dirigidos ya comprendidos en la suite. TypeScript y build PWA correctos. La suite de FastAPI ejecutó ocho pruebas sin inferencia externa.
- Chrome HTTPS: seis recorridos finales con datos sintéticos a 1440, 768 y 360 px. Cubrieron edición concurrente, avisos para hoy y vencidos, atención selectiva e idempotente, agregados, descargas privadas, invitaciones, revocación de membresía y sesión, auditoría, reactivación y separación de permisos. La galería local `D:/GanadoConecta-Etapa5-UI.zip` contiene 19 imágenes y las dos descargas sintéticas. El PDF tiene dos páginas, incluida la gráfica de peso. El XLSX tiene siete hojas y tres pesajes en el ejemplo. Su vista visual se generó en Chrome a partir del archivo descargado.
- La validación de OpenAPI y la configuración de Docker Compose se ejecutaron localmente. Queda pendiente medir reportes y exportaciones con volumen de producción y revisar dispositivos físicos y lector de pantalla.

## Cierre técnico del refinamiento

- **Regresión local.** Maven `verify` con PostgreSQL, Redis y Mailpit aislados: 230 pruebas, sin fallos ni omisiones. Incluye V1–V28 desde cero y la actualización desde V26 con conservación de datos. El recorrido opcional de primera contraseña pasó en Chrome con Mailpit y una identidad vinculada de ensayo. Google real sigue pendiente. Vitest aprobó 273 casos, Jest 11 y FastAPI 8. TypeScript, build PWA, OpenAPI y Compose correctos. Los reintentos dirigidos corresponden a casos incluidos en esas suites.
- **Navegador.** Seis grupos de recorridos sintéticos con Chrome por HTTPS. Comprobaciones responsive a 320, 360, 390, 768, 1024, 1440 y 1920 px, con foco, teclado, diálogos y ancho de contenido. Se confirmó la carga del tablero antes de capturarlo.
- **Exportaciones.** PDF y Excel descargados desde la consulta autorizada. Los tres pesajes del ejemplo se comprobaron como 390, 400 y 410 kg. El PDF representa fechas reales, incluye marcas visibles y conserva la tabla. La integración cubre inventario vacío, alcance individual y general, animales vendidos, nombres extensos y más de 50 pesajes. El XLSX abre con su estilo Normal, siete hojas, tipos de fecha y número y sin advertencias de openpyxl. Excel 16.0 abrió el libro en modo de solo lectura. La imagen de la hoja en la galería es una vista HTML generada a partir de ese archivo.
- **Evidencia local.** `D:/GanadoConecta-Etapa5-UI-Final.zip` reúne la galería sintética y los documentos originales. El JavaScript inicial se mantuvo en 315,09 kB y 96,29 kB gzip, frente a 314,90 kB y 96,23 kB gzip en la Etapa 4. Los módulos pesados conservan su carga diferida.
- Pendientes de validar con volumen de producción, lectores de pantalla y dispositivos físicos.
- En el cierre de seguridad se conservaron las 522 pruebas de la regresión anterior. La nueva comprobación de exportación usa PDF y XLSX generados desde PostgreSQL para verificar etiquetas con tildes, totales bajo filtros, siete hojas y celdas tipadas. La galería aprobada permanece como evidencia de la revisión visual.
