# SPEC-14 — Gestión privada avanzada del ganado

**Estado** — Alcance autorizado para implementación y revisión local de la Etapa 4.

Amplía RF04, RF05, RF06 y el registro de SPEC-01. Conserva los contratos de SPEC-02 a SPEC-09 y las sesiones de SPEC-13.

| Criterio | Resultado verificable |
|---|---|
| CA01 | La búsqueda por nombre, arete y raza y los filtros por categoría, sexo y estado operan sobre toda la ganadería. La paginación conserva el orden existente. Los pendientes locales siguen separados. |
| CA02 | Propietario y editor modifican datos descriptivos de una ficha confirmada con su versión vigente. Se conserva UUID, ganadería, sexo, creación, estado e historiales. Lector solo consulta. |
| CA03 | Una versión obsoleta produce 409. Se conserva el formulario para revisión. La edición registra actor, instante, versión y datos anteriores y nuevos de campos modificados. La coincidencia de arete es advertencia. |
| CA04 | Hasta cinco fotografías privadas JPEG/PNG de 5 MiB y 12 MP se recodifican sin metadatos. Se puede ampliar, seleccionar principal y eliminar con confirmación. La primera carga se vuelve principal y al retirarla se promueve la primera foto restante en el orden de la galería. |
| CA05 | Cada recurso privado revalida sesión y pertenencia. No se concede acceso por administración de plataforma. Fotos de ficha y de anuncio tienen ciclos de vida separados. |
| CA06 | El QR contiene una URL HTTPS con el UUID opaco del animal. Tras iniciar sesión solo una membresía vigente permite abrir la ficha. Un identificador ajeno o inexistente tiene la misma respuesta. |
| CA07 | La ficha móvil y de escritorio reúne datos reales, peso y variación, actividad y agenda registrada. El árbol muestra hasta dos generaciones ascendentes y descendencia directa, con navegación y alternativa textual. |
| CA08 | Se preservan altas individual, masiva y offline. Edición, fotografía y consulta de ficha confirmada requieren conexión. La etapa no incorpora operaciones nuevas a IndexedDB. |

## Refinamiento de la experiencia de la ficha

Al abrir la ficha se oculta el listado sin perder los filtros ni el cursor al regresar en la misma ganadería. El árbol gráfico enlaza dos generaciones ascendentes y la descendencia directa y mantiene una lista accesible. Una evaluación reproductiva se presenta con la fecha del registro. Las miniaturas de fotografías privadas se muestran al completar su decodificación.

La etiqueta imprime únicamente el QR y la marca por defecto. El usuario autorizado puede elegir mostrar el nombre del animal o uno de sus aretes. El PNG descargado y el contenido codificado conservan la URL privada sin datos adicionales. Una URL de loopback solo es accesible desde el equipo que ejecuta la aplicación.

Los permisos ganaderos se vuelven a verificar en cada solicitud, incluido el administrador de plataforma sin membresía. La edición y la galería requieren conexión. Las operaciones pendientes quedan en IndexedDB con el protocolo existente.
