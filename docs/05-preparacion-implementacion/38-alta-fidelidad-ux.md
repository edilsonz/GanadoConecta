# GanadoConecta · Alta fidelidad de la Etapa 1

La intervención reorganiza el espacio privado sin cambiar las altas, membresías, sesión ni registros del usuario. Amplía los [criterios de experiencia](../../specs/SPEC-01-registro-ganado-offline/experiencia-etapa-1.md) y la [evidencia de la Etapa 1](37-etapa-1-consolidacion-ux.md).

| Área | Implementación |
| --- | --- |
| Espacio privado | Menú persistente de 248 px y contraído de 76 px, barra superior con ganadería, rol, conexión y pendientes locales autorizados, y navegación lateral con retorno del foco en móvil. |
| Tablero | Bienvenida con imagen aprobada, indicadores operativos, cuadrícula de doce columnas, composición del inventario, gráfico individual de peso, actividades enlazadas y acceso a formularios existentes. El gráfico ofrece valores en kg, fechas, ayuda por foco y tabla. |
| Ganadería nueva | Guía de cinco pasos. Crea, ganado, sanidad, pesajes y agenda se verifican mediante registros confirmados. Si una consulta falla, el paso correspondiente queda por consultar. |
| Módulos | Listado por páginas con búsqueda y filtro, ficha con edad disponible y último peso autorizado, pestañas con acentos, iconografía común, jerarquía diferenciada para sanidad, reproducción, producción, calendario, reportes, análisis, anuncios y familia. La administración conserva su consulta autorizada. |
| Diseño | Tokens en CSS, SVG propios para iconografía y gráficos, componentes React y recursos de marca existentes. Inter puede usarse cuando esté instalado y la alternativa es Segoe UI o la sans serif del sistema. No se añadió una descarga de fuente, paquete de diseño ni dependencia al bundle. |

## Contrato agregado

El [resumen de SPEC-11](../../specs/SPEC-11-reportes-ganaderos/spec.md#resumen-operativo-para-el-tablero) consulta PostgreSQL por ganadería y conserva las garantías de la ruta de reportes. Se agrega una ruta GET protegida y se evitan descargas de páginas para contar bovinos. Los estados del tablero distinguen conteos históricos del inventario, evaluaciones de gestación confirmadas dentro del período de 30 días, y actividades abiertas de la agenda. La serie toma hasta las últimas 20 mediciones de un animal. El catálogo conserva su contrato de fotos de anuncios. La ficha no deduce ni reasigna fotos de publicación a una identidad privada.

## Verificación

- Reportes PostgreSQL: 5 pruebas aprobadas en una base aislada. Cubren el agregado, el inventario vacío, la separación por ganadería, acceso vigente, revocación, ausencia de credenciales de sesión y respuesta sin caché.
- Frontend: 254 pruebas Vitest y 11 Jest aprobadas en la regresión. Validaciones dirigidas para el gráfico, la ficha y la navegación, TypeScript y build PWA. El manifiesto conserva su identidad y se precargan 15 recursos de aplicación.
- Chrome HTTPS local: Propietario a 320, 390, 768, 1440 y 1920 px. También se revisaron Editor, Lector y Administración. Se verificaron ganadería con historial y ganadería vacía, selectores, accesos a formularios, enlace a una actividad, recuperación tras bloquear una consulta y foco de teclado en el menú.
- Se inspeccionaron las capturas reales y se ajustó el espaciado del encabezado, la lectura de etiquetas del gráfico en móvil y el enfoque de la ficha en las capturas. Los pares de color probados para texto, acciones y foco tuvieron relaciones de 4,76:1 o superiores. Queda pendiente la experiencia con lector de pantalla y dispositivos físicos.
- Chrome confirmó la instalación y el lanzamiento de la PWA en un perfil aislado. El perfil habitual y la cola IndexedDB se conservaron. Las fotografías y los datos sintéticos permanecen en el entorno local de revisión.

Aplicación de revisión en https://127.0.0.1:15183/. Se mantienen fuera de esta intervención Google, verificación de correo, recuperación de contraseña y PDP. No se realiza despliegue.

## Plan de consolidación

| Etapa | Alcance |
| --- | --- |
| 1 | Experiencia visual, navegación y accesibilidad de los flujos vigentes. |
| 2 | Acceso con Google, verificación de correo, recuperación de contraseña y perfil. |
| 3 | Catálogo público profesional y página de detalle del anuncio (PDP) con galería. |
| 4 | Fotografías individuales y galería privada por bovino, QR, edición de fichas y árbol genealógico interactivo. |
| 5 | Vistas semanales y mensuales del calendario, reportes avanzados, exportaciones y ampliaciones de acceso familiar y administración. |
| 6 | Evolución del asistente conversacional, funcionamiento offline y sincronización. |

La ficha utiliza el icono de ganado hasta que exista un contrato de fotografías privadas. Las imágenes públicas de anuncios siguen vinculadas a la publicación correspondiente.

## Ajustes finales de la Etapa 1

La persona responsable del proyecto aprobó el resultado visual y autorizó su integración el 6 de diciembre de 2026.

- El tablero distingue el total histórico y los recuentos explícitos por estado. Se comprobó la ganadería sintética Estancia Pukara · Chiara con 30 fichas, 26 activas y 4 vendidas. Las evaluaciones de gestación se cuentan por fecha del evento en el reporte de 30 días.
- Mi ganado separa el alta de la ficha y devuelve el foco al animal al cerrar su consulta. Cambiar de módulo cierra la vista de alta y conserva su borrador en memoria. La agenda resuelve el nombre mediante el contexto de la ganadería y la consulta de ficha autorizada.
- Pasaron la regresión de 254 pruebas Vitest y 11 Jest, las pruebas de los componentes afectados tras los últimos ajustes y 5 pruebas del resumen en PostgreSQL aislado. TypeScript y build PWA correctos. La prueba dirigida de animales cubre también la conservación del borrador al cambiar de módulo.
- Chrome HTTPS con el backend y PostgreSQL locales. Se revisaron 320, 390, 768, 1440 y 1920 px sin desbordamiento. Para 1440 y 1920 px se usaron también anchos efectivos equivalentes a zoom de 80 % y 125 % mediante Chrome DevTools Protocol. Se verificaron el menú por teclado, el foco del listado y de los atajos, una ganadería vacía y otra con datos, acceso familiar por rol, Administración y el aviso de IA desactivada.
- Chrome confirmó la instalación y el arranque de la PWA en un perfil temporal. Los pares seleccionados de texto y fondo probaron un mínimo de 5,85:1. Quedan pendientes las comprobaciones con lector de pantalla y en dispositivos físicos.

La galería definitiva local está en `.cache/etapa-1-ux-final/comparacion.html`. Conserva 25 capturas del entorno sintético en 8 comparaciones y 9 evidencias de recorridos y módulos. Las capturas locales quedan excluidas de Git.

En el cierre técnico pasaron las 132 pruebas de los 21 grupos Vitest afectados, TypeScript y el build PWA. Se retiraron dos reglas CSS sin uso. La regresión completa de frontend y la integración de reportes con PostgreSQL ya constaban en la validación anterior.
