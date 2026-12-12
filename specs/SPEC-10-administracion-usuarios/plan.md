# Plan — SPEC-10

Ampliar identidad con un caso de uso de consultas de plataforma, un contrato de repositorio y adaptadores HTTP/JDBC. V17 añade permiso sin asignaciones iniciales y auditoría. Revalidar cuenta, sesión y permiso en la transacción que consulta y audita. React incorpora una vista de administración según la comprobación de acceso. Reutilizar la bandeja y autorización de moderación de SPEC-09. Verificar con MockMvc/PostgreSQL aislado y Vitest.


## Contrato de la Etapa 5

V28 añade una bitácora de acciones separada de la auditoría existente de consultas. `POST /api/v1/administracion/usuarios/{usuarioId}/acciones` recibe acción y motivo; `GET /api/v1/administracion/acciones` admite cursor `antesDe`. El bloqueo transaccional serializa mutaciones y el permiso se revisa dentro de la transacción. Se reutiliza la revocación de sesiones en PostgreSQL y se conserva el mecanismo existente de contraseña.


## Refinamiento para el cierre

Resumen, usuarios, moderación y auditoría se consultan en secciones propias. Antes de una acción se confirma explícitamente la cuenta, la consecuencia y el motivo. El historial devuelve los correos actuales del actor y del objetivo como contexto de los UUID auditados. La API revalida sesión y permiso en cada acción. Suspender no cambia el dueño, las membresías, los anuncios, las invitaciones ni las operaciones pendientes: revoca las sesiones e impide nuevas escrituras bajo esa cuenta. Las invitaciones vigentes pueden ser gestionadas por quien conserve autoridad y los anuncios públicos siguen sujetos a su estado y a las reglas de publicación. La reautenticación de operaciones de identidad mantiene SPEC-13; ampliar esa política a las operaciones administrativas con una prueba dedicada sigue pendiente de definir.
