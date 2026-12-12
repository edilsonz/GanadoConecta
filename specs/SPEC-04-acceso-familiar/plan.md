# Plan — SPEC-04

- AF01/AF03: reutilizar autorización transaccional, sesiones y AU07.
- AF02: migración V12 con huella SHA-256 y estado; bloqueo de ganadería compartido con AU07 y bloqueo de la invitación antes de consumirla. Código por POST, jamás en URL ni en almacenamiento persistente del cliente.
- AF04: auditoría transaccional de altas/cambios mediante trigger y contexto de actor limitado a la transacción.
- REST privado bajo ganaderías y un punto autenticado de aceptación. React usa JWT en memoria y CSRF vigente.
- MockMvc y PostgreSQL aislado para AF01–AF04. Vitest para interacción y contrato del cliente.


## Contrato de la Etapa 5

El resumen protegido de familia incluye fecha de alta e historial reciente (50 cambios) sobre la auditoría existente. La reemisión usa la creación de invitación y su invalidación transaccional del código anterior; solo muestra el código recién generado. No hay transferencia ni entrega externa.


## Refinamiento para el cierre

Integrantes, invitaciones e historial tienen navegación propia. La fecha de alta, el estado y los roles se muestran como texto. Los códigos emitidos se ocultan al cambiar de sección o actualizar; siguen durando 48 horas y se usan una sola vez. El acceso continúa reservado al propietario vigente.
