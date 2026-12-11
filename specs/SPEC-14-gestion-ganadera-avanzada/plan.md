# Plan técnico SPEC-14

- Reutilizar el autorizador transaccional, la unidad de trabajo, las reglas de DatosAnimal y la proyección pública existente. PostgreSQL confirma ediciones por versión y guarda la auditoría en la misma transacción.
- Extender el listado actual con parámetros opcionales y proyecciones de peso y miniatura. Agregar consultas privadas acotadas para actividad y parentesco. Mantener la revisión pública de V19 para cambios de raza y categoría.
- Crear V26 de forma aditiva. La galería usa un directorio separado dentro del almacenamiento existente, UUID de servidor y miniaturas recodificadas. El archivo escrito en una transacción revertida se compensa y el borrado confirmado se registra para poder reintentar.
- Resolver enlaces de ficha por UUID con la membresía vigente. Generar QR localmente con ZXing core y una URL del origen HTTPS de configuración. La URL no concede permisos.
- Reutilizar las pestañas, formularios de historias y el gráfico temporal. Las imágenes se muestran mediante blobs en memoria, con solicitudes autenticadas y sin caché compartida.

El diagrama de parentescos se renderiza con nodos y conectores CSS dentro del módulo privado diferido. Los nombres solo se concatenan como texto de la etiqueta al imprimir. El servidor y las migraciones conservan el contrato anterior.
