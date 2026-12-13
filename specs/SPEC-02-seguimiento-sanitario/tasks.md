# Tareas — SPEC-02

- [x] S01 Migración y dominio sanitario.
- [x] S02 Casos de uso idempotentes de vacunación.
- [x] S03 REST, autorización e integración PostgreSQL de vacunaciones.
- [x] S04 React: formulario, listado y estados de vacunaciones.
- [x] S05 Otros eventos e historial unificado con filtros.
- [x] S06 Agenda sanitaria y estados derivados.
- [x] S07 IndexedDB y sincronización sanitaria integrados en el motor único:
  eventos y vacunaciones conservan ámbito, payload, IDs, lease y comprobante;
  manual y automática reutilizan autorización, Web Locks e idempotencia sin
  alterar `CREAR_ANIMAL`.
- [x] S08 Regresión y evidencia actualizadas: frontend 211/211, build
  PWA/TypeScript y backend sanitario PostgreSQL 8/8 con Flyway V1–V8.

## Revisión para Etapa 6
Se conserva la cola sanitaria y su sincronización en el motor único. Las fichas básicas preparadas no descargan el historial sanitario ni las fotografías. La consulta de conflictos no cambia el sobre original ni resuelve un resultado remoto incierto por similitud de datos.

### Consolidación Etapa 6

Los conflictos y rechazos de validación sanitarios pueden retirarse de la cola activa mediante confirmación explícita y autorización local de escritura. Se conserva el sobre con su estado original. El desbloqueo con autorización de escritura permite consultar la cola sanitaria. V5 cifra los sobres y sus comprobantes y preserva estado y lease. La conciliación de vacunas y eventos usa un endpoint de recibo exacto cuyo POST consulta únicamente y conserva la autorización transaccional actual.

Al reabrir el navegador sin conexión, el ámbito desbloqueado con escritura permite guardar vacunas y eventos sanitarios admitidos para fichas confirmadas en la copia preparada. Las pruebas dirigidas verificaron el uso de la cola cifrada y la protección de los recibos con el alcance de SPEC-01. El historial completo permanece en PostgreSQL. [Cierre de la Etapa 6](../SPEC-01-registro-ganado-offline/tasks.md#validaciones-finales-de-etapa-6).
