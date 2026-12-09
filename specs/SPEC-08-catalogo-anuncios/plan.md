# Plan — SPEC-08

V15 aditiva con anuncios, referencias y metadatos de fotos. Lectura SQL con proyección explícita e índices para catálogo, ámbito de propietario, paginación y filtros. Fotos reencodificadas en un directorio privado con ruta configurable; extremo público valida estado y pertenencia en cada lectura. REST usa las protecciones existentes en escrituras. Pruebas unitarias de decodificación, integración MockMvc/PostgreSQL y Vitest para visibilidad, filtros y respuesta pública.

## Caché del catálogo público · ADR-11

Spring Boot consulta la revisión vigente en PostgreSQL antes de leer la caché.
Redis guarda exclusivamente páginas de `GET /api/v1/catalogo`, bajo una
clave que identifica la versión de la proyección, la revisión de PostgreSQL,
el orden, los filtros y la página. TTL predeterminado de 30 segundos,
configurable entre 1 y 300 segundos. El TTL limita la retención, mientras
que la revisión evita servir publicaciones que hayan perdido autorización.

Los cambios de anuncios, fotografías, parentescos, atributos públicos de
animales y vigencia de ganaderías escriben una revisión UUID dentro de la
transacción PostgreSQL. V19 difiere la actualización a la confirmación
para adquirir el bloqueo compartido después de las escrituras de negocio.
La revisión se vuelve visible al confirmar. La
invalidación lógica es inmediata y no requiere borrar claves de Redis. Un
fallo revertido conserva la revisión anterior. Las claves antiguas expiran.

Los comandos Redis tienen plazos acotados. Ante error se registra la apertura
de una pausa breve, se consulta PostgreSQL y se reintenta Redis en una
lectura posterior. Se miden aciertos, ausencias, fallos y omisiones.
Los archivos de fotos, las fichas privadas, las sesiones y las credenciales
quedan fuera. Las fotos conservan su verificación individual en PostgreSQL.

## Contrato · Etapa 3

- `GET /api/v1/catalogo` añade `q` (hasta 120 caracteres), `orden` (RECIENTES, PRECIO_ASC, PRECIO_DESC) y `total`. Se conservan páginas de veinte entradas (hasta la 500) y `siguientePagina`. En empate de precio se usa fecha de publicación y, como desempate final, UUID. Redis identifica la versión de la proyección y todos los parámetros.
- `GET /api/v1/catalogo/{anuncio}` devuelve `anuncio` y `relacionados`. Los relacionados comparten categoría, se ordenan por fecha e ID y excluyen el anuncio consultado. Detalle y fotos verifican vigencia en PostgreSQL. `GET /api/v1/catalogo/seleccion?anuncios=` recupera en lote hasta veinte UUID y omite los anuncios no públicos. El comparador limita la selección a tres.
- `GET /api/v1/cuenta/favoritos-catalogo?pagina=`, `GET /api/v1/cuenta/favoritos-catalogo/estado?anuncios=` y `PUT|DELETE /api/v1/cuenta/favoritos-catalogo/{anuncio}` usan identidad de sesión. Las escrituras exitosas devuelven 204. Guardar un anuncio no público devuelve 404.
- En la ruta privada se añade `GET /{id}/vista-previa` y `GET /{id}/fotos/{foto}` con autorización vigente de propietario. Las respuestas públicas y privadas son `no-store`.
- V25 añade favoritos e índices parciales de precio sobre publicaciones. Búsqueda literal parametrizada sin nuevo servicio de búsqueda.

### Presentación y carga del refinamiento

El frontend difiere los módulos de catálogo, ganadería y administración. El Service Worker incluye los fragmentos estáticos y deja las API y fotografías fuera de caché. La actualización conserva la confirmación del usuario. Las miniaturas mantienen su tamaño mientras se descargan y se muestran después de descodificar. Se conserva el ajuste completo de la imagen ampliada y la autorización de la vista previa privada. El refinamiento respeta rutas, esquemas REST y caché Redis vigentes.
