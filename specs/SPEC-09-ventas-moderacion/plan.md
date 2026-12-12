# Plan — SPEC-09

V16 amplía estados, persiste recibos, permisos administrativos específicos y reportes. La venta comparte el bloqueo transaccional de ganadería con la publicación y conserva versión de creación de SPEC-01. Las escrituras administrativas bloquean actor, sesión, permiso y luego filas de moderación. El catálogo consulta PostgreSQL y excluye inmediatamente retiros y ventas. Pruebas HTTP/PostgreSQL aislado y Vitest; no se usa caché para decisiones de visibilidad.


## Contrato de la Etapa 5

`GET /api/v1/moderacion/anuncios` consulta un inventario paginado por UUID y filtro de estado con el permiso de moderación. Las decisiones conservan la auditoría original y muestran su autor. La recepción pública permanece deshabilitada.


## Refinamiento para el cierre

El inventario de moderación presenta separadamente los estados de los anuncios. La lista pendiente de reportes se muestra únicamente si la API confirma que la recepción está habilitada. Los moderadores conservan el historial de decisiones. La política pública continúa pendiente.
