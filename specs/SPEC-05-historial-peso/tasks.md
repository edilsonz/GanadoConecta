# Tareas — SPEC-05

- [x] PE01–PE03: migración, aplicación y adaptadores privados.
- [x] PE04: formulario, historial y gráfico React.
- [x] Pruebas dirigidas.

El 21/11/2026 se verificaron en PostgreSQL aislado el orden, último peso,
validación, idempotencia, rol lector y límite por animal. Las dos pruebas
dirigidas del panel React cubren gráfico, variación, vacío y fallo de consulta.
La regresión backend con Flyway V13 aprobó 158 pruebas, sin omisiones.
La revisión manual en Chrome está pendiente.

## Revisión para Etapa 6
La consulta conversacional toma las últimas mediciones y variaciones de pesajes confirmados. La Etapa 6 incorpora el pesaje local de fichas ya confirmadas y su envío por el motor compartido.

### Pesajes offline de la Etapa 6

El formulario del ámbito desbloqueado permite guardar un pesaje provisional sobre una ficha preparada ya confirmada. Se conserva un UUID para medición y operación, y se usa la cola cifrada y el motor existente. El recibo exacto verifica actor y datos contra PostgreSQL. Un bovino provisional se excluye explícitamente hasta obtener confirmación del servidor.

Chrome comprobó un pesaje tras reabrir el perfil sin conexión y una única medición confirmada en PostgreSQL después de la reconexión. Las pruebas dirigidas verificaron recibos exactos, ausencia, contenido distinto, aislamiento y reenvío idempotente. [Validaciones de la cola](../SPEC-01-registro-ganado-offline/tasks.md#validaciones-finales-de-etapa-6).
