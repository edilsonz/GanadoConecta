# Plan — SPEC-11

Adaptador de lectura transversal con contrato de aplicación y autorización vigente por ganadería. Una consulta SQL reúne agregados y la serie acotada en una sola instantánea. Reutiliza los esquemas e índices existentes, sin migración. React usa una vista, cliente HTTP y presentación accesible. Pruebas dirigidas con PostgreSQL aislado, Vitest y navegador.


## Contrato de la Etapa 5

`GET /api/v1/ganaderias/{ganaderiaId}/reportes/exportaciones/{formato}` reutiliza el caso de uso autorizado del reporte, con `formato` igual a `pdf` o `xlsx`. Las descargas se generan en memoria y se devuelven como adjuntos `private, no-store`. Se eligió Apache PDFBox 3.0.8 y Apache POI OOXML 6.0.0 porque el backend carecía de un generador mantenido para estos formatos. La ventana SQL agrega inventario y actividades y limita la serie de peso a las 50 mediciones visibles. El inventario es una foto del estado actual, mientras que eventos y campañas aplican el período solicitado.


## Refinamiento para el cierre

La interfaz distingue la consulta aplicada del borrador de filtros y bloquea descargas con cambios sin aplicar. Jerarquiza el inventario actual y los datos históricos del período. PDF y Excel se generan en memoria a partir de la misma consulta autorizada. PDF incluye cabecera compacta, indicadores y pesajes por fechas reales. XLSX declara estilo Normal, conserva fechas y números tipados y contiene siete hojas. Ante cambios concurrentes en PostgreSQL, la descarga consulta los datos vigentes con el mismo ámbito y filtros; no se almacena una instantánea del reporte de la pantalla.
