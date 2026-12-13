# Etapa 1 · Experiencia de uso para la versión final

Dirección visual V2 aprobada el 4 de diciembre de 2026. Esta etapa cambia la presentación y organización de los flujos existentes. Trazabilidad con RF01, RF02, RF17 y RF21 de SPEC-01, las consultas de SPEC-07, SPEC-11 y SPEC-12, y el acceso al catálogo de SPEC-08.

| Criterio | Comprobación |
| --- | --- |
| UX01 · Portada | Logo oficial, imagen altoandina sintética identificada, acciones hacia catálogo y acceso, y registro según entorno. PWA muestra instalación solo cuando el navegador la ofrece. |
| UX02 · Acceso y registro | Vistas independientes con navegación atrás/adelante, mostrar/ocultar contraseña con teclado, etiquetas, errores asociados, carga y confirmación de registro que enlaza al login. Sesión, renovación, CSRF y cierre conservan los contratos AU01–AU04. |
| UX03 · Autorización | El registro puede ocultarse por configuración visual cuando la política del entorno lo cierra. El servidor sigue aplicando la política efectiva. Solo se muestran acciones existentes. |
| UX04 · Ganaderías y navegación | Selector con ganaderías autorizadas, rol visible y navegación usable en escritorio, tablet y móvil. Conservar la selección al visitar el catálogo o la cuenta en la misma sesión. Al cambiar de ganadería, el resumen y formularios se aíslan en el nuevo contexto. |
| UX05 · Resumen | Alertas de hoy y vencidas primero, agenda próxima, totales sanitarios y reproductivos de los últimos 30 días y distribución sanitaria del reporte. Carga, respuesta vacía, fallo y permisos insuficientes se distinguen. No deducir totales del ganado de una página ni mostrar cifras sin fuente. |
| UX06 · Diseño reutilizable | Tokens de tipografía, color, foco y separación, controles con etiqueta, estados de carga/error/éxito/vacío y navegación usable con teclado. Probar 390, 768 y 1440 px, contrastes, orden de foco y ausencia de desplazamiento horizontal. |
| UX07 · Sin conexión | Conservar advertencias, instalación y actualizaciones de PWA, bloqueo de información privada si falta sesión y alcance de IndexedDB. Sin publicar en AWS. |

La revisión de alta fidelidad añade navegación adaptable, panel de doce columnas, cuatro cifras con semántica explícita y accesos a formularios vigentes. Se amplía UX05 con la composición autorizada, pesajes de una ficha seleccionada, agenda enlazada y primeros pasos basados en confirmaciones. El [resumen adicional](../SPEC-11-reportes-ganaderos/spec.md#resumen-operativo-para-el-tablero) evita calcular totales a partir de páginas. El listado y la ficha conservan sus contratos. El recorrido de captura incluye 390, 768, 1440 y 1920 px.

Google, correo verificado, recuperación, perfil, rediseño del catálogo y ficha pública individual permanecen para las etapas aprobadas en el plan de consolidación. Los datos y la arquitectura se conservan. Los resultados reales se registran en la evidencia de implementación.

Los ajustes finales de UX04–UX07 usan todo el espacio útil del panel con márgenes de 24 a 32 px en escritorio. Mi ganado distingue las fichas cargadas del total conocido, abre el alta por una acción explícita y conserva la búsqueda, el filtro y el foco al regresar de una ficha. Los formularios de sanidad, reproducción, pesaje y agenda se abren a petición. Los atajos mantienen el control por rol y sitúan el foco en el formulario. La revisión móvil empieza en 320 px. La instalación PWA aparece en el pie de página cuando el navegador la ofrece. Las advertencias de conexión y actualización conservan su ubicación y comportamiento.

Las funcionalidades reservadas se detallan en el [plan de consolidación](../../docs/05-preparacion-implementacion/38-alta-fidelidad-ux.md#plan-de-consolidación).
