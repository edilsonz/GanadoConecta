# SPEC-10 — Administración de usuarios

ACT03 · HU11 · RF11. El incremento permite consultar la administración de plataforma con permiso explícito vigente. Propietario, editor, lector y moderador requieren autorización de plataforma independiente para consultar cuentas.

- `GET /api/v1/administracion/acceso` verifica acceso. `GET /api/v1/administracion/usuarios` lista UUID, correo normalizado, estado, fecha de alta y si tiene permiso explícito de administración. Filtros opcionales `buscar` por correo exacto o UUID, `estado` ACTIVO/INACTIVO y `cursor` UUID. Páginas de 20 ordenadas por UUID.
- `GET /api/v1/administracion/estadisticas` devuelve cuentas y ganaderías totales y activas. Cada consulta de usuarios o estadísticas registra actor, tipo e instante. La auditoría de revisión de anuncios continúa en SPEC-09.
- Sesión ausente devuelve 401, permiso insuficiente 403 y filtros inválidos 400. Las respuestas usan no-store. No se devuelven credenciales, sesiones ni historiales privados.

| Criterio | Verificación |
|---|---|
| CA10-01 | Autorización por solicitud. Un propietario o un moderador sin permiso de plataforma recibe 403. |
| CA10-02 | Filtros, paginación, proyección mínima y agregaciones fieles a PostgreSQL. |
| CA10-03 | Auditoría de consultas autorizadas, sin almacenar los términos de búsqueda. Moderación conserva su permiso independiente. |
| CA10-04 | Las acciones administrativas requieren motivo, conservan historial y no dejan la plataforma sin un administrador activo. Suspender revoca las sesiones antes de confirmar el cambio. |

El entorno de pruebas usa un permiso inicial exclusivamente sintético. La recuperación de contraseñas conserva el flujo verificado de SPEC-13.


## Ampliación de la Etapa 5

El administrador de plataforma vigente puede suspender, reactivar, conceder o revocar permisos administrativos mediante acciones justificadas y auditadas. La suspensión revoca sesiones en la misma transacción. La reactivación conserva el historial y no restaura sesiones ni modifica membresías. Las mutaciones se serializan y el actor se revalida tras bloquear; el último administrador activo queda protegido. Los permisos de moderación y las membresías siguen siendo independientes.


## Refinamiento para el cierre

Resumen, usuarios, moderación y auditoría se consultan en secciones propias. Antes de una acción se confirma explícitamente la cuenta, la consecuencia y el motivo. El historial devuelve los correos actuales del actor y del objetivo como contexto de los UUID auditados. La API revalida sesión y permiso en cada acción. Suspender no cambia el dueño, las membresías, los anuncios, las invitaciones ni las operaciones pendientes: revoca las sesiones e impide nuevas escrituras bajo esa cuenta. Las invitaciones vigentes pueden ser gestionadas por quien conserve autoridad y los anuncios públicos siguen sujetos a su estado y a las reglas de publicación. Las acciones `SUSPENDER`, `REACTIVAR`, `CONCEDER_ADMIN` y `REVOCAR_ADMIN` exigen una prueba reciente de contraseña local. `POST /api/v1/administracion/usuarios/{usuarioId}/acciones/reautenticacion` recibe acción, motivo y contraseña actual y devuelve `autorizacion` (`no-store`). La mutación recibe esa prueba en el cuerpo. El backend vincula la prueba a actor, sesión, cuenta objetivo, acción y motivo, exige permiso vigente en ambas solicitudes y la consume en la transacción de una mutación aplicada. Caduca en cinco minutos. Una prueba ausente, vencida, usada o ajena recibe 403. Una cuenta solo Google debe establecer primero una contraseña mediante SPEC-13.
