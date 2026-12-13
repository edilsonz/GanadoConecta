# SPEC-08 — Anuncios y catálogo público

ACT01/ACT02 → HU12/HU13/HU14 → RF12/RF13/RF14/RF18 → AC01/AC04/AC05, ADR-08/ADR-11/ADR-14/ADR-15.

El propietario vigente prepara anuncios de animales de su ganadería. Indica título, características, ubicación general, precio solicitado en PEN y, opcionalmente, un contacto con autorización explícita. La categoría, raza y sexo provienen de campos de ficha permitidos. La genealogía es optativa por anuncio y se limita a relación, categoría y raza registradas de madre y padre, sin nombres, identificadores ni historial. El propietario puede publicar desde borrador, pausar, publicar nuevamente tras pausa y retirar. El retiro es final.

El visitante consulta anuncios publicados, filtra por categoría, raza, sexo, ubicación general y rango de precio, y navega por páginas. La proyección pública excluye IDs internos de animales y ganaderías, anotaciones, aretes, ubicación precisa y cualquier historial. El formulario solicita expresamente que la ubicación y características ingresadas sean públicas y generales.

| Criterio | Verificación |
|---|---|
| CA08-01 | Titular crea y edita, y controla visibilidad; revocados, roles insuficientes y ajenos se rechazan. |
| CA08-02 | Catálogo anónimo con filtros, orden estable y paginación; pausa y retiro dejan de aparecer inmediatamente. |
| CA08-03 | Contacto y genealogía se proyectan solo tras autorización explícita. |
| CA08-04 | Fotos JPEG/PNG de hasta 5 MiB y 12 megapíxeles se decodifican y reencodifican; se guardan hasta cinco por anuncio. Solo un anuncio público habilita su consulta pública. |

El almacenamiento local usa un adaptador de desarrollo configurable. El proveedor definitivo queda pendiente. El flujo inicial excluye pagos, negociación, transporte y transferencias.

La lectura pública puede usar Redis detrás del contrato de caché del catálogo.
Debe devolver la misma proyección y paginación que PostgreSQL. Los cambios
confirmados que alteran visibilidad o contenido invalidan la revisión anterior.
Ante ausencia, caducidad o caída de Redis, la consulta usa PostgreSQL.
[Diseño y criterios técnicos de caché](plan.md#caché-del-catálogo-público--adr-11)

## Etapa 3 · catálogo y ficha pública

| Criterio | Verificación |
|---|---|
| CA08-05 | Búsqueda por subcadena literal sin distinguir mayúsculas en título, características, raza y ubicación pública. Filtros combinables, orden reciente o por precio, paginación y total de coincidencias públicas. La URL conserva la búsqueda al volver del detalle. |
| CA08-06 | La PDP se identifica por UUID público y muestra galería, contacto y genealogía autorizados y hasta tres anuncios vigentes de la misma categoría. Faltantes y no públicos responden 404. |
| CA08-07 | Cada cuenta administra sus favoritos de forma idempotente y solo consulta los que siguen públicos. Las selecciones del visitante usan solo UUID en memoria y no se transfieren a una cuenta. |
| CA08-08 | Comparar hasta tres publicaciones vigentes y compartir una URL pública. La PWA no conserva respuestas del catálogo ni fotografías. |
| CA08-09 | El propietario vigente puede previsualizar el anuncio y sus fotos sin publicar el borrador. Se mantienen los permisos y límites de CA08-01–04. |

Edad y peso quedan fuera de la proyección. El contacto se toma del anuncio: un número internacional válido o un móvil peruano de nueve dígitos activa llamada y WhatsApp. Otros contactos declarados se muestran como texto. Los visitantes pueden conservar hasta veinte favoritos durante la visita.

### Refinamiento de experiencia · Etapa 3

La navegación móvil mantiene el menú general y los accesos al catálogo, favoritos y comparación. Los filtros se muestran en el panel lateral de escritorio y en un panel desplegable móvil. Los filtros aplicados y la página siguen en la URL. El comparador presenta los atributos públicos por fila. En pantallas estrechas solo se desplaza su tabla y los encabezados de atributo permanecen visibles. Se puede quitar un anuncio o limpiar la selección. Los borradores tienen una vista previa modal privada con retorno de foco.
